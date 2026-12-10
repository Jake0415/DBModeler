/**
 * Y.Doc → 화면 값(LiveItems) — 갱신마다 바뀐 항목만 다시 읽는다(300 엔터티 문서에서 편집 한 건에 전체를 다시 만들지 않게).
 * 결과는 model-doc liveItems(doc)와 같아야 한다(시험이 대조). 바뀌지 않은 엔터티는 같은 객체를 그대로 넘겨 노드가 다시 그려지지 않는다.
 * 관계 · 보기는 그 맵이나 엔터티가 바뀐 갱신에서(FK 짝 · 위치가 살아 있는 엔터티 · 속성에 따라 보이므로), 메모는 메모 맵이 바뀐 갱신에서만 다시 읽는다.
 */
import * as Y from 'yjs';
import { REL_KINDS, isDocStdStatus, entitiesMap, memosMap, relationsMap, viewsMap, type AttrSnap, type EntitySnap, type IndexSnap, type LiveItems, type MemoSnap, type RelKind, type RelationSnap, type ViewSnap, type YMap } from '@neodb/model-doc';

const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const live = (m: unknown): m is YMap => m instanceof Y.Map && (m.get('del') === undefined || m.get('del') === null);

/* ---- model-doc snapshot.ts 선택 칸(F-417 · 602m) 읽기와 같게 — G6F08: 표준 표시 s · 후보 · 기본값 · ix · uks · ref.ver가 화면 값에서 빠져 있었다 ---- */
const filledStr = (v: unknown): v is string => typeof v === 'string' && v !== '';
const idList = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.every(filledStr);
const strList = (v: unknown): string[] | null => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? [...(v as string[])] : null);
function attrExtra(a: YMap): Partial<AttrSnap> {
  const out: Partial<AttrSnap> = {};
  for (const k of ['reqDoc', 'exReason', 'term', 'naReason'] as const) {
    const v = a.get(k);
    if (filledStr(v)) out[k] = v;
  }
  if (a.get('cand') === true) out.cand = true;
  const s = a.get('s');
  if (isDocStdStatus(s)) out.s = s;
  const dv = a.get('defaultValue');
  if (filledStr(dv)) out.defaultValue = dv;
  const fc = a.get('fkCand') as { table?: unknown; column?: unknown } | null | undefined;
  if (fc && typeof fc === 'object' && typeof fc.table === 'string') out.fkCand = { table: fc.table, column: typeof fc.column === 'string' ? fc.column : null };
  return out;
}
function entityExtra(e: YMap, alive: ReadonlySet<string>): Partial<EntitySnap> {
  const out: Partial<EntitySnap> = {};
  for (const k of ['reqDoc', 'term', 'exReason'] as const) {
    const v = e.get(k);
    if (filledStr(v)) out[k] = v;
  }
  if (e.get('ex') === true) out.ex = true;
  const ix = e.get('ix');
  if (Array.isArray(ix) && ix.every((x) => !!x && typeof x === 'object' && filledStr((x as IndexSnap).n) && idList((x as IndexSnap).c))) {
    const list = (ix as IndexSnap[]).map((x) => ({ n: x.n, c: x.c.filter((id) => alive.has(id)) })).filter((x) => x.c.length > 0);
    if (list.length) out.ix = list;
  }
  const uks = e.get('uks');
  if (Array.isArray(uks) && uks.every(idList)) {
    const list = (uks as string[][]).map((g) => g.filter((id) => alive.has(id))).filter((g) => g.length > 0);
    if (list.length) out.uks = list;
  }
  const x = e.get('xDiff') as { n?: unknown; d?: unknown } | null | undefined;
  if (x && typeof x === 'object') {
    const n = strList(x.n), d = strList(x.d);
    if (n && d && (n.length || d.length)) out.xDiff = { n, d };
  }
  return out;
}

/** model-doc snapshot.ts entitySnap과 같은 읽기 */
function readEntity(e: YMap): EntitySnap {
  const attrs = e.get('attrs');
  const list: Array<EntitySnap['attrs'][number] & { ord: number }> = [];
  if (attrs instanceof Y.Map)
    (attrs as Y.Map<YMap>).forEach((a) => {
      if (!live(a)) return;
      list.push({
        ...attrExtra(a),
        id: str(a.get('id')), name: str(a.get('name')), phys: str(a.get('phys')),
        type: strOrNull(a.get('type')), len: numOrNull(a.get('len')), scale: numOrNull(a.get('scale')),
        pk: a.get('pk') === true, nn: a.get('nn') === true, dom: strOrNull(a.get('dom')), desc: str(a.get('desc')), imp: strOrNull(a.get('imp')),
        ord: numOrNull(a.get('ord')) ?? 0,
      });
    });
  list.sort((x, y) => x.ord - y.ord || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const ref = e.get('ref') as { area?: unknown; id?: unknown; ver?: unknown } | null | undefined;
  const ver = ref && typeof ref === 'object' && typeof ref.ver === 'number' && Number.isInteger(ref.ver) && ref.ver >= 1 ? ref.ver : null;
  return {
    id: str(e.get('id')), name: str(e.get('name')), phys: str(e.get('phys')), desc: str(e.get('desc')),
    ref: ref && typeof ref === 'object' ? { area: str(ref.area), id: str(ref.id), ...(ver !== null ? { ver } : {}) } : null,
    imp: strOrNull(e.get('imp')),
    attrs: list.map(({ ord: _ord, ...rest }) => rest),
    ...entityExtra(e, new Set(list.map((a) => a.id))),
  };
}

const byId = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const num = (v: unknown): number => numOrNull(v) ?? 0;
const liveOf = (map: Y.Map<YMap>): YMap[] => {
  const out: YMap[] = [];
  map.forEach((m) => {
    if (live(m)) out.push(m);
  });
  return out;
};

/** model-doc liveItems의 관계 읽기 — 지운 속성을 가리키는 FK 짝은 뺀다 */
function readRelations(doc: Y.Doc, ents: ReadonlyMap<string, EntitySnap>): RelationSnap[] {
  const has = (eid: string, aid: string) => !!ents.get(eid)?.attrs.some((a) => a.id === aid);
  return liveOf(relationsMap(doc))
    .map((r) => {
      const from = str(r.get('from')), to = str(r.get('to'));
      const fk: { child: string; parent: string }[] = [];
      const fkMap = r.get('fk');
      if (fkMap instanceof Y.Map)
        (fkMap as Y.Map<unknown>).forEach((parent, child) => {
          if (typeof parent === 'string' && has(to, child) && has(from, parent)) fk.push({ child, parent });
        });
      fk.sort((x, y) => (x.child < y.child ? -1 : x.child > y.child ? 1 : 0));
      const kind = r.get('kind');
      // TP2603x-01: FK 제외 사유(602m noFk) — 화면 모델 검증(toDdlExtra → fkMiss 판정)이 쓴다
      const noFk = r.get('noFk');
      // T-P2-G6F01: 배타 묶음 id(602m xg) — 캔버스 배타 호 · 관계 패널 [배타 해제]가 쓴다
      const xg = r.get('xg');
      return {
        ...(typeof xg === 'string' && xg ? { xg } : {}),
        ...(typeof noFk === 'string' && noFk ? { noFk } : {}),
        id: str(r.get('id')), from, to, kind: (REL_KINDS as readonly unknown[]).includes(kind) ? (kind as RelKind) : 'nonid',
        name: str(r.get('name')), card: str(r.get('card')), opt: str(r.get('opt')), onDelete: str(r.get('onDelete')),
        imp: strOrNull(r.get('imp')), fk,
      };
    })
    .sort(byId);
}
function readViews(doc: Y.Doc, ents: ReadonlyMap<string, EntitySnap>): ViewSnap[] {
  return liveOf(viewsMap(doc))
    .map((v) => {
      const pos: ViewSnap['pos'] = [];
      const pm = v.get('pos');
      if (pm instanceof Y.Map)
        (pm as Y.Map<unknown>).forEach((p, entity) => {
          if (ents.has(entity) && p && typeof p === 'object') pos.push({ entity, x: num((p as { x: unknown }).x), y: num((p as { y: unknown }).y) });
        });
      pos.sort((x, y) => (x.entity < y.entity ? -1 : x.entity > y.entity ? 1 : 0));
      return { id: str(v.get('id')), name: str(v.get('name')), imp: strOrNull(v.get('imp')), pos };
    })
    .sort(byId);
}
function readMemos(doc: Y.Doc): MemoSnap[] {
  return liveOf(memosMap(doc))
    // by = 작성자(메모 머리 ‘메모 · <이름>’ — BH-model-211) — 없는 옛 메모는 칸 없음(model-doc toLiveItems와 같은 모양)
    .map((m) => {
      const by = m.get('by');
      return { id: str(m.get('id')), text: str(m.get('text')), view: strOrNull(m.get('view')), x: num(m.get('x')), y: num(m.get('y')), imp: strOrNull(m.get('imp')), ...(typeof by === 'string' && by ? { by } : {}) };
    })
    .sort(byId);
}

export interface DocView {
  get(): LiveItems;
  subscribe(fn: (items: LiveItems) => void): () => void;
  destroy(): void;
}

export function createDocView(doc: Y.Doc): DocView {
  const cache = new Map<string, EntitySnap>();
  const fill = () => {
    cache.clear();
    entitiesMap(doc).forEach((e, id) => {
      if (live(e)) cache.set(id, readEntity(e));
    });
  };
  fill();
  const sorted = () => [...cache.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let items: LiveItems = { entities: sorted(), relations: readRelations(doc, cache), views: readViews(doc, cache), memos: readMemos(doc) };
  const subs = new Set<(i: LiveItems) => void>();
  const ents = entitiesMap(doc);
  const rels = relationsMap(doc), views = viewsMap(doc), memos = memosMap(doc);

  const onTx = (tx: Y.Transaction) => {
    const touched = new Set<string>();
    let relCh = false, viewCh = false, memoCh = false;
    for (const [type] of tx.changedParentTypes) {
      // 어느 최상위 맵 밑인가 — 부모를 따라 올라간다
      let t: Y.AbstractType<unknown> = type as Y.AbstractType<unknown>;
      let child: Y.AbstractType<unknown> | null = null;
      while (t._item && t._item.parent) {
        child = t;
        t = t._item.parent as Y.AbstractType<unknown>;
      }
      if (t === (ents as unknown)) {
        if (child?._item?.parentSub) touched.add(child._item.parentSub);
        else if (type === (ents as unknown)) tx.changed.get(type)?.forEach((k) => k && touched.add(k));
      } else if (t === (rels as unknown)) relCh = true;
      else if (t === (views as unknown)) viewCh = true;
      else if (t === (memos as unknown)) memoCh = true;
    }
    // 최상위 entities 맵에서 키가 바뀐 경우(새 엔터티 · 통째 교체)
    (tx.changed as Map<unknown, Set<string | null>>).get(ents)?.forEach((k) => k && touched.add(k));
    if (!touched.size && !relCh && !viewCh && !memoCh) return;
    let entsChanged = false;
    for (const id of touched) {
      const e = ents.get(id);
      if (live(e)) cache.set(id, readEntity(e));
      else cache.delete(id);
      entsChanged = true;
    }
    items = {
      entities: entsChanged ? sorted() : items.entities,
      relations: relCh || entsChanged ? readRelations(doc, cache) : items.relations,
      views: viewCh || entsChanged ? readViews(doc, cache) : items.views,
      memos: memoCh ? readMemos(doc) : items.memos,
    };
    subs.forEach((f) => f(items));
  };
  doc.on('afterTransaction', onTx);
  return {
    get: () => items,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    destroy() {
      doc.off('afterTransaction', onTx);
      subs.clear();
    },
  };
}
