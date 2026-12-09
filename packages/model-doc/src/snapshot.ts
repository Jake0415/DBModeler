// liveItems · toSnapshot · fromSnapshot · canonicalize (§13.1 — 지운 항목은 스냅샷 · 제출본 해시 · DDL에서 제외)
import * as Y from 'yjs';
import { addAttr, addEntity, addMemo, addRelation, addView, entitiesMap, initDoc, memosMap, metaMap, relationsMap, viewsMap, type YMap } from './doc.js';
import {
  REL_KINDS, SCHEMA_VER, isDocStdStatus, isSupportedSchemaVer,
  type AttrSnap, type DocMeta, type EntityRef, type EntitySnap, type LiveItems, type MemoSnap, type RelKind, type RelationSnap, type Snapshot, type ViewSnap,
} from './schema.js';
import { isFilledStr, isIndexList, isRefVer, isUkList } from './mark-values.js';

const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const num = (v: unknown): number => numOrNull(v) ?? 0;
const byId = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** del 표시가 붙지 않은 항목인가(형식이 틀린 del도 지운 것으로 본다 — 쓰기 검증이 따로 거부). */
export function isLive(m: unknown): m is YMap {
  return m instanceof Y.Map && (m.get('del') === undefined || m.get('del') === null);
}

function liveMaps(map: Y.Map<YMap>): YMap[] {
  const out: YMap[] = [];
  map.forEach((m) => { if (isLive(m)) out.push(m); });
  return out;
}

const strList = (v: unknown): string[] | null => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? [...(v as string[])] : null);

type AttrExtra = Pick<AttrSnap, 'defaultValue' | 'fkCand' | 's' | 'reqDoc' | 'exReason' | 'term' | 'cand' | 'naReason'>;

/** 비지 않은 글 칸들 — 형식이 틀리거나 비면 칸 없음 */
function filled<K extends string>(m: YMap, keys: readonly K[]): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  for (const k of keys) { const v = m.get(k); if (isFilledStr(v)) out[k] = v; }
  return out;
}

/** F-417 · T-P2-602m 선택 칸 — 형식이 맞을 때만 읽는다(없거나 틀리면 칸 없음) */
function attrExtra(a: YMap): AttrExtra {
  const out: AttrExtra = filled(a, ['reqDoc', 'exReason', 'term', 'naReason'] as const);
  if (a.get('cand') === true) out.cand = true;
  const s = a.get('s');
  if (isDocStdStatus(s)) out.s = s;
  const dv = a.get('defaultValue');
  if (typeof dv === 'string' && dv !== '') out.defaultValue = dv;
  const fc = a.get('fkCand') as { table?: unknown; column?: unknown } | null | undefined;
  if (fc && typeof fc === 'object' && typeof fc.table === 'string') out.fkCand = { table: fc.table, column: typeof fc.column === 'string' ? fc.column : null };
  return out;
}

function xDiffOf(e: YMap): Pick<EntitySnap, 'xDiff'> {
  const x = e.get('xDiff') as { n?: unknown; d?: unknown } | null | undefined;
  if (!x || typeof x !== 'object') return {};
  const n = strList(x.n), d = strList(x.d);
  return n && d && (n.length || d.length) ? { xDiff: { n, d } } : {};
}

function attrSnap(a: YMap): AttrSnap & { ord: number } {
  return {
    ...attrExtra(a),
    id: str(a.get('id')), name: str(a.get('name')), phys: str(a.get('phys')),
    type: strOrNull(a.get('type')), len: numOrNull(a.get('len')), scale: numOrNull(a.get('scale')),
    pk: a.get('pk') === true, nn: a.get('nn') === true, dom: strOrNull(a.get('dom')), desc: str(a.get('desc')), imp: strOrNull(a.get('imp')),
    ord: num(a.get('ord')),
  };
}

/** T-P2-602m 엔터티 선택 칸 — ix · uks는 살아 있는 속성 id만 남기고 빈 열 · 묶음은 뺀다(지운 속성을 확정본 · DDL에 넣지 않음) */
function entityExtra(e: YMap, live: ReadonlySet<string>): Pick<EntitySnap, 'reqDoc' | 'term' | 'ix' | 'uks' | 'ex' | 'exReason'> {
  const out: Pick<EntitySnap, 'reqDoc' | 'term' | 'ix' | 'uks' | 'ex' | 'exReason'> = filled(e, ['reqDoc', 'term', 'exReason'] as const);
  if (e.get('ex') === true) out.ex = true;
  const ix = e.get('ix');
  if (isIndexList(ix)) {
    const list = ix.map((x) => ({ n: x.n, c: x.c.filter((id) => live.has(id)) })).filter((x) => x.c.length > 0);
    if (list.length) out.ix = list;
  }
  const uks = e.get('uks');
  if (isUkList(uks)) {
    const list = uks.map((g) => g.filter((id) => live.has(id))).filter((g) => g.length > 0);
    if (list.length) out.uks = list;
  }
  return out;
}

function refOf(e: YMap): EntityRef | null {
  const ref = e.get('ref') as { area?: unknown; id?: unknown; ver?: unknown } | null | undefined;
  if (!ref || typeof ref !== 'object') return null;
  return isRefVer(ref.ver) ? { area: str(ref.area), id: str(ref.id), ver: ref.ver } : { area: str(ref.area), id: str(ref.id) };
}

function entitySnap(e: YMap): EntitySnap {
  const attrs = e.get('attrs');
  const list = attrs instanceof Y.Map ? liveMaps(attrs as Y.Map<YMap>).map(attrSnap) : [];
  list.sort((x, y) => x.ord - y.ord || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return {
    id: str(e.get('id')), name: str(e.get('name')), phys: str(e.get('phys')), desc: str(e.get('desc')),
    ref: refOf(e),
    imp: strOrNull(e.get('imp')),
    attrs: list.map(({ ord: _ord, ...rest }) => rest),
    ...xDiffOf(e),
    ...entityExtra(e, new Set(list.map((a) => a.id))),
  };
}

/** 지운 항목을 뺀 살아 있는 항목 — 엔터티 · 관계 · 보기 · 메모는 id 순서, 속성은 ord · id 순서. */
export function liveItems(doc: Y.Doc): LiveItems {
  const entities = liveMaps(entitiesMap(doc)).map(entitySnap).sort(byId);
  const liveAttr = new Map(entities.map((e) => [e.id, new Set(e.attrs.map((a) => a.id))]));
  const relations: RelationSnap[] = liveMaps(relationsMap(doc)).map((r) => {
    const from = str(r.get('from')), to = str(r.get('to'));
    const fkMap = r.get('fk');
    const fk: { child: string; parent: string }[] = [];
    if (fkMap instanceof Y.Map) {
      (fkMap as Y.Map<unknown>).forEach((parent, child) => {
        // 지운 속성을 가리키는 짝은 확정본에 넣지 않는다
        if (typeof parent === 'string' && liveAttr.get(to)?.has(child) && liveAttr.get(from)?.has(parent)) fk.push({ child, parent });
      });
    }
    fk.sort((x, y) => (x.child < y.child ? -1 : x.child > y.child ? 1 : 0));
    const kind = r.get('kind');
    return {
      id: str(r.get('id')), from, to, kind: (REL_KINDS as readonly unknown[]).includes(kind) ? (kind as RelKind) : 'nonid',
      name: str(r.get('name')), card: str(r.get('card')), opt: str(r.get('opt')), onDelete: str(r.get('onDelete')),
      imp: strOrNull(r.get('imp')), fk,
      ...filled(r, ['xg', 'noFk'] as const),
    };
  }).sort(byId);
  const views: ViewSnap[] = liveMaps(viewsMap(doc)).map((v) => {
    const posMap = v.get('pos');
    const pos: ViewSnap['pos'] = [];
    if (posMap instanceof Y.Map) {
      (posMap as Y.Map<unknown>).forEach((p, entity) => {
        if (liveAttr.has(entity) && p && typeof p === 'object') pos.push({ entity, x: num((p as { x: unknown }).x), y: num((p as { y: unknown }).y) });
      });
    }
    pos.sort((x, y) => (x.entity < y.entity ? -1 : x.entity > y.entity ? 1 : 0));
    return { id: str(v.get('id')), name: str(v.get('name')), imp: strOrNull(v.get('imp')), pos };
  }).sort(byId);
  const memos: MemoSnap[] = liveMaps(memosMap(doc)).map((m) => ({
    id: str(m.get('id')), text: str(m.get('text')), view: strOrNull(m.get('view')), x: num(m.get('x')), y: num(m.get('y')), imp: strOrNull(m.get('imp')),
  })).sort(byId);
  return { entities, relations, views, memos };
}

export function readMeta(doc: Y.Doc): DocMeta {
  const m = metaMap(doc);
  return { systemCode: str(m.get('systemCode')), area: str(m.get('area')), ver: num(m.get('ver')) };
}

/** 정해진 순서의 JSON 스냅샷(지운 항목 제외). */
export function toSnapshot(doc: Y.Doc): Snapshot {
  const m = metaMap(doc).get('schemaVer');
  return { schemaVer: typeof m === 'number' ? m : SCHEMA_VER, meta: readMeta(doc), ...liveItems(doc) };
}

/**
 * 사본 본문의 extra(이전 판 · 직접 만든 사본 — 저장된 표준 표시 · 연결 신청 문서, TPG6F26-03 · D-086 덧붙임 2) — fromSnapshot이 만든 문서에만 붙는다.
 * Y 상태에는 넣지 않는다(공동 편집 · 저장 · toSnapshot · 해시에 나가지 않음). 화면이 판정 입력을 worker(modelOfSnapshot)와 같은 우선순위로 병합할 때 읽는다.
 */
const restoredExtra = new WeakMap<Y.Doc, object>();
/** fromSnapshot으로 만든 문서의 사본 본문 extra — 없으면 undefined */
export const snapshotExtraOf = (doc: Y.Doc): object | undefined => restoredExtra.get(doc);

/**
 * 스냅샷 → 새 Y.Doc(확정본에서 다음 작업 버전을 시작할 때). 같은 id를 그대로 쓴다.
 * schemaVer는 스냅샷 값을 그대로 남긴다(F-280 — 현재 상수로 덮지 않음). 지원 범위(MIN_SCHEMA_VER ~ SCHEMA_VER) 밖이면 예외.
 */
export function fromSnapshot(snap: Snapshot): Y.Doc {
  if (!isSupportedSchemaVer(snap.schemaVer)) throw new Error(`지원하지 않는 문서 schemaVer입니다: ${String(snap.schemaVer)}`);
  const doc = new Y.Doc();
  const extra = (snap as { extra?: unknown }).extra;
  if (extra && typeof extra === 'object') restoredExtra.set(doc, extra);
  doc.transact(() => {
    initDoc(doc, snap.meta);
    metaMap(doc).set('schemaVer', snap.schemaVer);
    for (const e of snap.entities) {
      addEntity(doc, {
        id: e.id, name: e.name, phys: e.phys, desc: e.desc, ref: e.ref, imp: e.imp, xDiff: e.xDiff ?? null,
        reqDoc: e.reqDoc ?? null, term: e.term ?? null, ix: e.ix ?? null, uks: e.uks ?? null, ex: e.ex ?? null, exReason: e.exReason ?? null,
      });
      e.attrs.forEach((a, i) => addAttr(doc, e.id, { ...a, ord: i + 1 }));
    }
    for (const r of snap.relations) addRelation(doc, r);
    for (const v of snap.views) addView(doc, v);
    for (const m of snap.memos) addMemo(doc, m);
  });
  return doc;
}

function canon(v: unknown): string | undefined {
  if (v === undefined || typeof v === 'function') return undefined;
  if (v === null) return 'null';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`정규화할 수 없는 숫자입니다(유한하지 않음): ${v}`);
    return JSON.stringify(Object.is(v, -0) ? 0 : v);
  }
  if (typeof v === 'string') return JSON.stringify(v.normalize('NFC'));
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v)) return `[${v.map((x) => canon(x) ?? 'null').join(',')}]`;
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const parts: string[] = [];
    for (const k of Object.keys(o).sort()) {
      const c = canon(o[k]);
      if (c !== undefined) parts.push(`${JSON.stringify(k.normalize('NFC'))}:${c}`);
    }
    return `{${parts.join(',')}}`;
  }
  throw new Error(`정규화할 수 없는 값입니다: ${typeof v}`);
}

/**
 * 정규화 문자열 — 키 정렬 · 숫자 표현 고정(-0 → 0, 유한하지 않은 숫자는 오류) · 문자열 NFC · undefined 칸 생략.
 * 해시는 호출하는 쪽이 node:crypto 또는 WebCrypto로 만든다(라이브러리에 Node 모듈을 넣지 않기 위해).
 */
export function canonicalize(value: Snapshot | unknown): string {
  return canon(value) ?? 'null';
}
