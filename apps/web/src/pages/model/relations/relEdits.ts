/**
 * 관계 편집 쓰기(T-P2-406c) — 관계명 · 카디널리티 · 선택성 · ON DELETE · 유형(식별/비식별) · FK 짝 · M:N 해소 · 관계 삭제.
 * 모두 transactAtomic(doc, fn, LOCAL) 한 번 = 갱신 하나 = 되돌리기 한 건. 관계 · FK를 새로 만드는 부분은 applyFkPlan(사본 안)으로만.
 * 지움은 del 표시(map.delete 금지), FK 짝 빼기는 남은 짝으로 새 맵을 넣는다. 목업 relSetKind/relSetCard/relSetOpt/relSetDel/relMap 3037 ~ 3104 · relDelete/doRelDel 3105 ~ 3141 · mnPlan 2148.
 */
import * as Y from 'yjs';
import { addEntity, applyFkPlan, attrExpect, attrsOf, lastOrd, newId, nextEntitySeq, relationsMap, setRelationMarks, transactAtomic, type ApplyResult, type LiveItems, type RelationInput, type RelationSnap, type YMap } from '@neodb/model-doc';
import { LOCAL } from '../collabPort';
import * as ed from '../edits';
import { PlanFail } from '../keys';
import { prunePairs } from './prune';
import { childRelsOf, pkReach, relCols, relOf, toFkPlan, type PlanRow, type Seed } from './relOps';

const relY = (w: Y.Doc, id: string): YMap => {
  const r = relationsMap(w).get(id);
  if (!(r instanceof Y.Map) || r.get('del')) throw new Error(`관계 ${id}가 없습니다`);
  return r;
};
const attrY = (w: Y.Doc, eid: string, aid: string): YMap | null => {
  const a = attrsOf(w, eid)?.get(aid);
  return a instanceof Y.Map && !a.get('del') ? a : null;
};
const mark = (by: string, grp: string) => ({ at: new Date().toISOString(), by, grp });
function pkEnd(attrs: Y.Map<YMap>, except: string): number {
  const live = (a: YMap) => !a.get('del') && a.get('id') !== except;
  const last = lastOrd(attrs, (a) => live(a) && a.get('pk') === true);
  let next = Infinity;
  attrs.forEach((a) => {
    const o = a.get('ord');
    if (live(a) && a.get('pk') !== true && typeof o === 'number' && o > last && o < next) next = o;
  });
  return next === Infinity ? last + 1 : (last + next) / 2;
}
function dropPairs(r: YMap, pred: (child: string, parent: string) => boolean) {
  const fk = r.get('fk') as Y.Map<string> | undefined;
  const keep: Array<[string, string]> = [];
  let n = 0;
  fk?.forEach((p, c) => (pred(c, p) ? n++ : keep.push([c, p])));
  if (!n) return;
  const m = new Y.Map<string>();
  keep.forEach(([c, p]) => m.set(c, p));
  r.set('fk', m);
}
/** 사본 안에서 계획 적용 — 어긋나면 사본을 버린다 */
export function applyIn(w: Y.Doc, rows: PlanRow[], relations: Array<RelationInput & { id: string }> = []): ApplyResult {
  if (!rows.length && !relations.length) return { ok: true, relations: [], used: [], made: [] };
  const r = applyFkPlan(w, toFkPlan(w, rows, relations));
  if (!r.ok) throw new PlanFail(r);
  return r;
}
function atomic(doc: Y.Doc, fn: (w: Y.Doc) => void): ApplyResult {
  try {
    transactAtomic(doc, fn, LOCAL);
  } catch (er) {
    if (er instanceof PlanFail) return er.res;
    throw er;
  }
  return { ok: true, relations: [], used: [], made: [] };
}

/* ---------- 배타 관계(목업 2137 ~ 2154줄 — model-doc RelationSnap.xg) ---------- */
export const XOR_HINT = '같은 부모에서 나간 관계선 2개를 차례로 클릭하세요 · Esc 취소';
export const XOR_NEXT = '두 번째 관계선을 클릭하세요 · 같은 부모에서 나간 관계여야 합니다';
export const XOR_BAD = '같은 부모에서 나간 관계선 2개를 고르세요';
export const XOR_OFF = '배타 관계를 해제했습니다';
/** 묶을 수 있나 — 서로 다른 두 관계 · 같은 부모 · 둘 다 재귀 아님(목업 2142줄) */
export function canXor(a: RelationSnap | undefined, b: RelationSnap | undefined): boolean {
  return !!a && !!b && a.id !== b.id && a.from === b.from && a.from !== a.to && b.from !== b.to;
}
/** 두 관계를 한 배타 묶음으로(같은 xg — 갱신 한 번 = 되돌리기 한 건). 묶음 id를 돌려준다 */
export function groupXor(doc: Y.Doc, a: string, b: string): string {
  const g = `x${newId()}`;
  transactAtomic(
    doc,
    (w) => {
      // 이미 묶여 있던 관계를 다른 짝과 다시 묶으면 옛 묶음에서 그 관계가 빠진다 — 옛 묶음에 남는 관계가 하나뿐이면 그 xg도 뺀다(홀로 남지 않게 — TPG6F01-01).
      // 둘 이상 남으면 그 묶음은 그대로다(같은 xg가 둘이면 호를 그린다 — 목업 725 ~ 731줄, TPG6F01-R1-02)
      const rm = relationsMap(w);
      const old = new Set([a, b].map((id) => rm.get(id)?.get('xg')).filter((x): x is string => typeof x === 'string' && !!x));
      const rest = new Map<string, string[]>();
      rm.forEach((r, id) => {
        const xg = r.get('xg');
        if (id !== a && id !== b && !r.get('del') && typeof xg === 'string' && old.has(xg)) rest.set(xg, [...(rest.get(xg) ?? []), id]);
      });
      const left = [...rest.values()].filter((ids) => ids.length === 1).flat();
      if (left.length) setRelationMarks(w, left, { xg: null });
      setRelationMarks(w, [a, b], { xg: g });
    },
    LOCAL,
  );
  return g;
}
/** [배타 해제] — 같은 묶음의 관계 모두에서 xg를 뺀다(목업 2154줄). 푼 관계 수 */
export function ungroupXor(doc: Y.Doc, items: LiveItems, xg: string): number {
  const ids = items.relations.filter((r) => r.xg === xg).map((r) => r.id);
  if (ids.length) transactAtomic(doc, (w) => setRelationMarks(w, ids, { xg: null }), LOCAL);
  return ids.length;
}

/** 관계 칸 쓰기(이름 · ON DELETE 등) — 바뀐 칸이 없으면 false */
export function setRelField(doc: Y.Doc, id: string, p: Partial<Pick<RelationSnap, 'name' | 'onDelete' | 'card' | 'opt' | 'kind'>>): boolean {
  return transactAtomic(
    doc,
    (w) => {
      const r = relY(w, id);
      let ch = false;
      for (const [k, v] of Object.entries(p)) {
        if (v === undefined || r.get(k) === v) continue;
        r.set(k, v);
        ch = true;
      }
      return ch;
    },
    LOCAL,
  );
}

/** 카디널리티 — 정확히 1개면 1:1(식별은 그대로), 아니면 1:1을 비식별로 */
export function setCard(doc: Y.Doc, r: RelationSnap, v: string): void {
  const kind = v === '1' ? (r.kind === 'id' ? 'id' : 'one') : r.kind === 'one' ? 'nonid' : r.kind;
  setRelField(doc, r.id, { card: v, kind });
}
/** 선택성 — FK 필수가 따라 바뀜, 필수면 SET NULL을 막기로. 돌려준 값: ON DELETE를 바꿨나 */
export function setOpt(doc: Y.Doc, items: LiveItems, r: RelationSnap, v: string): boolean {
  const cols = relCols(items, r);
  let changed = false;
  transactAtomic(
    doc,
    (w) => {
      const y = relY(w, r.id);
      y.set('opt', v);
      for (const a of cols) if (!a.pk) attrY(w, r.to, a.id)?.set('nn', v === 'must');
      if (v === 'must' && y.get('onDelete') === 'setnull') {
        y.set('onDelete', 'none');
        changed = true;
      }
    },
    LOCAL,
  );
  return changed;
}

/**
 * 유형 바꾸기 — 식별: FK가 자식 PK · 필수가 되고 손자에 FK(rows)를 함께, 비식별: FK를 PK에서 빼고 손자 FK(이 키가 닿은 것)는 지운다.
 * 돌려준 값: 손자 수(식별 = 만든 FK, 비식별 = 지운 FK)
 */
export function setKind(doc: Y.Doc, items: LiveItems, r: RelationSnap, toId: boolean, rows: PlanRow[], by: string): ApplyResult & { down?: number } {
  const cols = relCols(items, r);
  const down = toId ? rows.length : cols.flatMap((a) => pkReach(items, r.to, a.id)).length;
  const reach = toId ? [] : cols.flatMap((a) => pkReach(items, r.to, a.id));
  const res = atomic(doc, (w) => {
    const y = relY(w, r.id);
    const grp = newId();
    for (const g of reach) {
      attrY(w, g.ent.id, g.attr.id)?.set('del', mark(by, grp));
      const gr = relationsMap(w).get(g.rel.id);
      if (gr instanceof Y.Map) dropPairs(gr, (c) => c === g.attr.id);
    }
    const attrs = attrsOf(w, r.to)!;
    for (const a of cols) {
      const x = attrY(w, r.to, a.id);
      if (!x) continue;
      if (toId && x.get('pk') !== true) x.set('ord', pkEnd(attrs, a.id));
      x.set('pk', toId);
      x.set('nn', toId || relOf(items, r).opt === 'must');
    }
    y.set('kind', toId ? 'id' : relOf(items, r).card === '1' ? 'one' : 'nonid');
    if (toId) {
      y.set('opt', 'must');
      if (y.get('onDelete') === 'setnull') y.set('onDelete', 'none');
      applyIn(w, rows);
    }
    prunePairs(w);
  });
  return res.ok ? { ...res, down } : res;
}

/**
 * FK 짝 바꾸기 — 부모 키 pk의 짝을 child(없음 = '')로. 새 짝은 applyFkPlan(use)로 붙여 타입 · 도메인 · 필수를 부모 키에 맞춘다.
 * 앞 짝이 관계가 스스로 만든 역할 컬럼(ORG_ · UPR_ + 키 물리명)이고 새 짝이 있으면 그 컬럼은 지운다.
 * 돌려준 값: 지운 자동 컬럼 이름 · 맞춤 여부
 */
export function remap(doc: Y.Doc, items: LiveItems, r: RelationSnap, pk: string, child: string, by: string, rows: PlanRow[] = []): ApplyResult & { dropped?: string; fit?: boolean; gn?: number } {
  const p = items.entities.find((e) => e.id === r.from)!, c = items.entities.find((e) => e.id === r.to)!;
  const key = p.attrs.find((a) => a.id === pk)!;
  const prevPair = r.fk.find((f) => f.parent === pk);
  const prev = prevPair ? c.attrs.find((a) => a.id === prevPair.child) : undefined;
  const x = child ? c.attrs.find((a) => a.id === child) : undefined;
  const bare = prev ? prev.phys.replace(/^(ORG_|UPR_)/, '') : '';
  const auto = !!prev && !!x && bare !== prev.phys && (bare === key.phys || bare.replace(/_\d+$/, '') === key.phys);
  const fit = !!x && (x.type !== key.type || x.len !== key.len || x.scale !== key.scale || (x.dom ?? null) !== (key.dom ?? null));
  /* 식별 관계의 앞 짝이 자식 PK였으면 그 키가 닿은 손자 FK를 지운다(목업 relMap — pkReach) */
  const grand = prev && prev.id !== child && r.kind === 'id' && prev.pk && r.from !== r.to ? pkReach(items, c.id, prev.id) : [];
  const res = atomic(doc, (w) => {
    const y = relY(w, r.id);
    const grp = newId();
    dropPairs(y, (_c, par) => par === pk);
    for (const g of grand) attrY(w, g.ent.id, g.attr.id)?.set('del', mark(by, grp));
    if (prev && prev.id !== child) {
      const pv = attrY(w, r.to, prev.id);
      if (pv && auto) pv.set('del', mark(by, grp));
      else if (pv && r.kind === 'id' && pv.get('pk') === true) pv.set('pk', false);
    }
    prunePairs(w);
    if (!x) return;
    const plan = {
      rows: [
        {
          relation: r.id,
          parent: { attr: pk, expect: attrExpect(w, r.from, pk) },
          choice: 'use' as const,
          use: { attr: x.id, expect: attrExpect(w, r.to, x.id) },
          pk: r.kind === 'id' && r.from !== r.to ? true : undefined,
          nn: r.from !== r.to && (r.kind === 'id' || relOf(items, r).opt === 'must'),
        },
      ],
    };
    const a = applyFkPlan(w, plan);
    if (!a.ok) throw new PlanFail(a);
    /* 새 짝이 식별 관계의 키가 됐으면 손자에 FK 전파(해소 계획 rows — 이름 겹침은 해소 창에서 정함) */
    applyIn(w, rows);
  });
  return res.ok ? { ...res, dropped: auto && prev ? prev.phys || prev.name : undefined, fit, gn: grand.length + rows.length } : res;
}
/**
 * FK 짝 바꾸기에서 손자로 내려보낼 씨앗 — 식별 관계에서 새 짝이 아직 PK가 아니면(목업 relMap dupFlow seeds).
 * 확정 때 새 짝은 부모 키(pk) 타입 · 길이 · 소수 · 도메인으로 바뀐 뒤 손자에 전파되므로 미리보기도 변경 후 값으로(TP2406c-02)
 */
export function remapSeeds(items: LiveItems, r: RelationSnap, child: string, pk: string): Seed[] {
  const c = items.entities.find((e) => e.id === r.to);
  const x = child ? c?.attrs.find((a) => a.id === child) : undefined;
  if (!c || !x || r.kind !== 'id' || x.pk || r.from === r.to) return [];
  const key = items.entities.find((e) => e.id === r.from)?.attrs.find((a) => a.id === pk);
  const fit = key ? { fit: { ent: r.from, attr: key.id } } : {};
  const typed = key ? { type: key.type, len: key.len, scale: key.scale, dom: key.dom } : {};
  return childRelsOf(items.relations, c.id)
    .filter((r2) => r2.id !== r.id)
    .map((rel) => ({ rel, key: { ...x, ...typed, pk: true }, ...fit }));
}

/** 관계 삭제 — del: FK 컬럼도(식별이면 손자 FK까지) · keep: 컬럼은 남김(식별 자식은 PK 그대로) · plain: PK에서 빼고 일반 컬럼 */
export function deleteRel(doc: Y.Doc, items: LiveItems, r: RelationSnap, opt: 'del' | 'keep' | 'plain', by: string): { n: number; gn: number; cols: number } {
  const cols = relCols(items, r);
  const grand = opt === 'del' && r.kind === 'id' ? cols.flatMap((a) => pkReach(items, r.to, a.id)) : [];
  transactAtomic(
    doc,
    (w) => {
      const grp = newId();
      for (const g of grand) attrY(w, g.ent.id, g.attr.id)?.set('del', mark(by, grp));
      for (const a of cols) {
        const x = attrY(w, r.to, a.id);
        if (!x) continue;
        if (opt === 'del') x.set('del', mark(by, grp));
        else if (opt === 'plain' && x.get('pk') === true) x.set('pk', false);
      }
      relY(w, r.id).set('del', mark(by, grp));
      prunePairs(w);
    },
    LOCAL,
  );
  return { n: opt === 'del' ? cols.length : 0, gn: grand.length, cols: cols.length };
}

/** M:N 해소 — M:N 관계를 지우고(del 표시) 교차 엔터티 + 식별 관계 둘 + 두 부모 PK를 applyFkPlan 한 번(같은 트랜잭션) */
export function resolveMn(
  doc: Y.Doc,
  mn: RelationSnap,
  cross: { id: string; name: string; phys: string; x: number; y: number; view: string },
  rels: Array<RelationInput & { id: string }>,
  rows: PlanRow[],
  by: string,
): ApplyResult {
  return atomic(doc, (w) => {
    relY(w, mn.id).set('del', mark(by, newId()));
    addEntity(w, { id: cross.id, name: cross.name, phys: cross.phys, seq: nextEntitySeq(w) });
    ed.setPositions(w, cross.view, new Map([[cross.id, { x: cross.x, y: cross.y }]]));
    applyIn(w, rows, rels);
  });
}
