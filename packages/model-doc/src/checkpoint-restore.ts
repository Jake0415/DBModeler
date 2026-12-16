// 작업본 시점으로 되돌리기(T-P2-406kc · 설계 §13.1 304 ~ 316줄 · 목업 app.js checkpointDiff 2250 · checkpointPick 2315 · checkpointApply 2335).
// 순수 함수 — 브라우저(406r 시점 비교 창)와 서버(collab 묶음 checkpoint_restore)가 같은 규칙을 쓴다(종속 규칙이 서로 다르면 409가 계속 남는다).
//
// 행 키(비교 · 선택 · 적용의 단위 — 안정 id만, 이름으로 짝짓지 않는다):
//   E:<엔터티 id>                  엔터티 값(속성 · 배치 제외)
//   A:<엔터티 id>:<속성 id>        속성 하나
//   R:<관계 id>                    관계(FK 연결 = 관계의 fk 짝 포함)
//   M:<메모 id>                    메모
//   V:<보기 id>                    보기(이름)
//   P:<보기 id>:<엔터티 id>        보기 안 엔터티 배치(위치)
//   W:<위 키>                      지운 항목의 같은 id를 되살린 뒤 그 시점 값으로 덮기(기본 해제)
// rowItemKeys(row) = 그 행을 적용하면 바뀌는 item_changes 키(안정 id) — 동료 편집 보호(묶음 watch) · ‘남이 바꿈’ 판정에 쓴다.
//
// 목업과 다른 점(모델 문서의 모양 때문): FK 연결은 속성 표시(fk · fkg · fkp)가 아니라 관계의 fk 짝(자식 속성 id → 부모 속성 id)이다.
//   그래서 속성 행 값에는 FK가 없고, FK 연결은 관계 행을 적용할 때만 그 시점대로 맞춘다(fkSync). 부모 키 이름 따라가기(목업 WR5-02)는 id로 이어지므로 필요 없다.
import * as Y from 'yjs';
import { addAttr, addEntity, addMemo, addRelation, addView, attrsOf, entitiesMap, memosMap, relationsMap, viewsMap, type YMap } from './doc.js';
import { canonicalize, isLive, liveItems } from './snapshot.js';
import type { AttrSnap, DelMark, EntitySnap, LiveItems, MemoSnap, RelationSnap, Snapshot, ViewSnap } from './schema.js';

export type CheckpointRowKind = 'entity' | 'attr' | 'relation' | 'memo' | 'view' | 'layout';
/** revive = 그 시점에는 있었음(지금 지운 항목이면 같은 id · 지울 때 값 그대로, 아예 없으면 그 시점 값으로 만듦) · del = 그 시점에 없음 → 지운 항목으로 · set = 값 되돌림 · cover = 시점 값으로 덮기(W:) */
export type CheckpointRowOp = 'revive' | 'del' | 'set' | 'cover';

export interface CheckpointRow {
  key: string;
  kind: CheckpointRowKind;
  /** 항목 안정 id(속성 = 속성 id · 배치 = 엔터티 id) */
  id: string;
  op: CheckpointRowOp;
  name: string;
  /** 먼저 골라야 하는 행(이 행만 고를 수 없음) */
  need: string[];
  /** 이 행이 딸린 행(화면은 그 아래 들여 보임) */
  of: string[];
  /** 이 행이 골라지면 함께 골라짐(지금 없는 것을 다시 만드는 행에만) */
  bound?: string;
  /** 그 시점 뒤 다른 사람이 바꿈(opt.changes가 있을 때) — 기본 해제 */
  other: boolean;
  /** 바꾼 다른 사람(id) */
  by: string[];
  /** 기본 해제(지운 항목에 보관된 더 나중 값을 덮는 행) */
  keep: boolean;
  /** 적용할 수 없음(남는 관계의 FK 컬럼을 없애는 속성) — 고르면 빠진다 */
  dead: boolean;
  /** 바뀌는 칸 이름(set · cover) */
  fields: string[];
  /** 이 행을 적용하면 바뀌는 item_changes 키 */
  items: string[];
  /** 엔터티를 지운 항목으로 보내면 함께 바뀌는 관계 id(같은 grp) */
  impact?: string[];
}

export interface CheckpointDiffOptions {
  /** 그 시점 뒤 항목별 변경자(item_changes 키 → 사용자 id · 마지막 순번) — 406kb modelCheckpointChanges */
  changes?: ReadonlyMap<string, { users: readonly string[]; lastSeq?: number }>;
  /** 나(이 사람의 변경은 ‘남이 바꿈’이 아니다) */
  me?: string;
}

export interface CheckpointPickResult { keys: string[]; forced: string[]; dropped: string[]; lone: string[]; notes: Record<string, string> }
export interface CheckpointApplyResult { done: string[]; skip: string[]; guard: string[] }

/* ---------- 항목 값 ---------- */

type AttrFields = Omit<AttrSnap, 'id'>;
interface Items {
  ent: Map<string, EntitySnap>;
  attr: Map<string, Map<string, AttrSnap>>;
  rel: Map<string, RelationSnap>;
  memo: Map<string, MemoSnap>;
  view: Map<string, ViewSnap>;
  /** 행 키 → 비교 문자열 */
  val: Map<string, string>;
}

const entVal = (e: EntitySnap): Record<string, unknown> => { const { attrs: _a, id: _i, seq: _s, ...rest } = e; return rest; }; // seq = 생성 순번(되돌리는 값 아님)
const attrVal = (a: AttrSnap): AttrFields => { const { id: _i, ...rest } = a; return rest; };
const relVal = (r: RelationSnap): Record<string, unknown> => { const { id: _i, ...rest } = r; return rest; };
const viewVal = (v: ViewSnap): Record<string, unknown> => ({ name: v.name, imp: v.imp });
const memoVal = (m: MemoSnap): Record<string, unknown> => { const { id: _i, ...rest } = m; return rest; };

function itemsOf(s: LiveItems): Items {
  const out: Items = { ent: new Map(), attr: new Map(), rel: new Map(), memo: new Map(), view: new Map(), val: new Map() };
  for (const e of s.entities) {
    out.ent.set(e.id, e);
    out.val.set(`E:${e.id}`, canonicalize(entVal(e)));
    const am = new Map<string, AttrSnap>();
    for (const a of e.attrs) { am.set(a.id, a); out.val.set(`A:${e.id}:${a.id}`, canonicalize(attrVal(a))); }
    out.attr.set(e.id, am);
  }
  for (const r of s.relations) { out.rel.set(r.id, r); out.val.set(`R:${r.id}`, canonicalize(relVal(r))); }
  for (const m of s.memos) { out.memo.set(m.id, m); out.val.set(`M:${m.id}`, canonicalize(memoVal(m))); }
  for (const v of s.views) {
    out.view.set(v.id, v);
    out.val.set(`V:${v.id}`, canonicalize(viewVal(v)));
    for (const p of v.pos) out.val.set(`P:${v.id}:${p.entity}`, canonicalize({ x: p.x, y: p.y }));
  }
  return out;
}

/** 지운 표시를 모두 걷어 낸 사본의 항목(지운 항목의 ‘지울 때 값’) — 원본 문서는 건드리지 않는다 */
function allItems(doc: Y.Doc): Items {
  const tmp = new Y.Doc();
  try {
    Y.applyUpdate(tmp, Y.encodeStateAsUpdate(doc));
    tmp.transact(() => {
      const undel = (m: YMap): void => { if (m.get('del') !== undefined) m.delete('del'); };
      entitiesMap(tmp).forEach((e) => {
        if (!(e instanceof Y.Map)) return;
        undel(e);
        const am = e.get('attrs');
        if (am instanceof Y.Map) (am as Y.Map<YMap>).forEach((a) => { if (a instanceof Y.Map) undel(a); });
      });
      for (const m of [relationsMap(tmp), viewsMap(tmp), memosMap(tmp)]) m.forEach((x) => { if (x instanceof Y.Map) undel(x); });
    });
    return itemsOf(liveItems(tmp));
  } finally {
    tmp.destroy();
  }
}

const grpOf = (m: unknown): string | null => {
  if (!(m instanceof Y.Map)) return null;
  const d = m.get('del') as DelMark | null | undefined;
  return d && typeof d === 'object' && typeof d.grp === 'string' ? d.grp : d === undefined || d === null ? null : '';
};

/** 살아 있는 관계의 FK 짝에서 자식 속성 id → 관계 id */
function fkChildOf(rels: Iterable<RelationSnap>): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of rels) for (const p of r.fk) out.set(p.child, r.id);
  return out;
}

const parse = (k: string): { t: string; a: string; b: string } => {
  const i = k.indexOf(':'), j = k.indexOf(':', i + 1);
  return { t: k.slice(0, i), a: j < 0 ? k.slice(i + 1) : k.slice(i + 1, j), b: j < 0 ? '' : k.slice(j + 1) };
};
const KIND_OF: Record<string, CheckpointRowKind> = { E: 'entity', A: 'attr', R: 'relation', M: 'memo', V: 'view', P: 'layout' };

function fieldsDiff(a: string | undefined, b: string | undefined): string[] {
  const x = (a ? JSON.parse(a) : {}) as Record<string, unknown>, y = (b ? JSON.parse(b) : {}) as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((f) => JSON.stringify(x[f]) !== JSON.stringify(y[f])).sort();
}

/* ---------- 비교 ---------- */

/**
 * 그 시점(cp) ↔ 지금 문서(doc — 지운 항목 포함)를 안정 id 항목 키로 비교해, 그 시점으로 되돌리면 생길 변경 행을 만든다(이름 짝짓기 없음).
 * 딸린 행은 부모 행 바로 아래 순서. 같으면 빈 목록.
 */
export function checkpointDiff(cp: Snapshot | LiveItems, doc: Y.Doc, opt: CheckpointDiffOptions = {}): CheckpointRow[] {
  const C = itemsOf(cp), S = itemsOf(liveItems(doc)), T = allItems(doc);
  const ents = entitiesMap(doc), rels = relationsMap(doc), views = viewsMap(doc), memos = memosMap(doc);
  const rows: CheckpointRow[] = [];
  const nmE = (id: string): string => S.ent.get(id)?.name ?? C.ent.get(id)?.name ?? T.ent.get(id)?.name ?? id;
  const nmV = (id: string): string => S.view.get(id)?.name ?? C.view.get(id)?.name ?? T.view.get(id)?.name ?? id;
  const attrOf = (I: Items, e: string, a: string): AttrSnap | undefined => I.attr.get(e)?.get(a);
  const nameOf = (k: string): string => {
    const p = parse(k);
    switch (p.t) {
      case 'E': return nmE(p.a);
      case 'A': return `${nmE(p.a)}.${(attrOf(S, p.a, p.b) ?? attrOf(C, p.a, p.b) ?? attrOf(T, p.a, p.b))?.name ?? p.b}`;
      case 'R': { const r = S.rel.get(p.a) ?? C.rel.get(p.a) ?? T.rel.get(p.a); return r ? `${nmE(r.from)} → ${nmE(r.to)}` : p.a; }
      case 'M': return (S.memo.get(p.a) ?? C.memo.get(p.a) ?? T.memo.get(p.a))?.text.slice(0, 30) || '메모';
      case 'V': return nmV(p.a);
      default: return `${nmV(p.a)} · ${nmE(p.b)}`;
    }
  };
  const mk = (key: string, op: CheckpointRowOp, extra: Partial<CheckpointRow> = {}): CheckpointRow => {
    const inner = key.startsWith('W:') ? key.slice(2) : key;
    const p = parse(inner);
    const id = p.t === 'A' || p.t === 'P' ? p.b : p.a;
    return { key, kind: KIND_OF[p.t]!, id, op, name: nameOf(inner), need: [], of: [], other: false, by: [], keep: false, dead: false, fields: [], items: [], ...extra };
  };
  // 지운 항목에 있는 같은 id(쌍둥이)
  const trashed = (k: string): boolean => {
    const p = parse(k);
    if (p.t === 'E') return ents.has(p.a) && !isLive(ents.get(p.a));
    if (p.t === 'A') { const a = attrsOf(doc, p.a)?.get(p.b); return a !== undefined && !isLive(a); }
    if (p.t === 'R') return rels.has(p.a) && !isLive(rels.get(p.a));
    if (p.t === 'M') return memos.has(p.a) && !isLive(memos.get(p.a));
    if (p.t === 'V') return views.has(p.a) && !isLive(views.get(p.a));
    return false;
  };
  const entGone = (e: string): boolean => !S.ent.has(e);          // 지금 살아 있지 않음
  const entNew = (e: string): boolean => !C.ent.has(e);           // 그 시점에 없음
  const viewGone = (v: string): boolean => !S.view.has(v);
  const viewNew = (v: string): boolean => !C.view.has(v);

  const keys = new Set([...C.val.keys(), ...S.val.keys()]);
  for (const k of [...keys].sort()) {
    const c = C.val.get(k), s = S.val.get(k);
    if (c === s) continue;
    const p = parse(k);
    // 돌아오거나 가는 엔터티 · 보기는 자기 속성 · 배치를 함께 데려간다 — 한 행(아래에서 따로 비교)
    if (p.t === 'A' && ((s === undefined && entGone(p.a)) || (c === undefined && entNew(p.a)))) continue;
    if (p.t === 'P' && ((s === undefined && (entGone(p.b) || viewGone(p.a))) || (c === undefined && (entNew(p.b) || viewNew(p.a))))) continue;
    if (p.t === 'P') { rows.push(mk(k, 'set', { fields: fieldsDiff(s, c) })); continue; }
    const op: CheckpointRowOp = s === undefined ? 'revive' : c === undefined ? 'del' : 'set';
    const row = mk(k, op, op === 'set' ? { fields: fieldsDiff(s, c) } : {});
    rows.push(row);
    if (op === 'revive' && trashed(k)) {
      const t = T.val.get(k);
      if (t !== undefined && t !== c) rows.push(mk(`W:${k}`, 'cover', { keep: true, need: [k], of: [k], fields: fieldsDiff(t, c) }));
    }
  }
  // 지운 항목에서 되살아나는 엔터티 — 같은 grp로 함께 지운 속성이 함께 돌아온다(reviveEntity). 그 시점과 다른 속성 · 배치는 따로 고르는 행(기본 해제)
  for (const [eid, ce] of C.ent) {
    if (!entGone(eid) || !trashed(`E:${eid}`)) continue;
    const em = ents.get(eid)!, g = grpOf(em);
    const am = em.get('attrs');
    const back = new Map<string, AttrSnap>();
    if (am instanceof Y.Map) (am as Y.Map<YMap>).forEach((a, aid) => { const ga = grpOf(a); if (ga === null || (g && ga === g)) { const v = attrOf(T, eid, aid); if (v) back.set(aid, v); } });
    const ek = `E:${eid}`;
    for (const aid of new Set([...ce.attrs.map((a) => a.id), ...back.keys()])) {
      const c = C.val.get(`A:${eid}:${aid}`), b = back.has(aid) ? canonicalize(attrVal(back.get(aid)!)) : undefined;
      if (c === b) continue;
      const op: CheckpointRowOp = b === undefined ? 'revive' : c === undefined ? 'del' : 'set';
      rows.push(mk(`A:${eid}:${aid}`, op, { keep: true, need: [ek], of: [ek], fields: op === 'set' ? fieldsDiff(b, c) : [] }));
    }
    for (const v of S.view.values()) {
      const pk = `P:${v.id}:${eid}`, c = C.val.get(pk), t = T.val.get(pk);
      if (c !== t && (c !== undefined || t !== undefined)) rows.push(mk(pk, 'set', { keep: true, need: [ek], of: [ek], fields: fieldsDiff(t, c) }));
    }
  }
  // 지운 항목에서 되살아나는 보기 — 배치는 지울 때 그대로(그 시점과 다른 배치는 기본 해제 행)
  for (const vid of C.view.keys()) {
    if (!viewGone(vid) || !trashed(`V:${vid}`)) continue;
    const vk = `V:${vid}`;
    const ids = new Set<string>();
    for (const k of [...C.val.keys(), ...T.val.keys()]) if (k.startsWith(`P:${vid}:`)) ids.add(k);
    for (const pk of ids) {
      const e = parse(pk).b;
      if (!S.ent.has(e)) continue;
      const c = C.val.get(pk), t = T.val.get(pk);
      if (c !== t) rows.push(mk(pk, 'set', { keep: true, need: [vk], of: [vk], fields: fieldsDiff(t, c) }));
    }
  }

  // 딸린 행 · 먼저 골라야 하는 행 · 함께 되살아나는 행
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const add = (r: CheckpointRow, f: 'of' | 'need', k: string | undefined): void => { if (k && k !== r.key && byKey.has(k) && !r[f].includes(k)) r[f].push(k); };
  const eRow = (id: string): CheckpointRow | undefined => byKey.get(`E:${id}`);
  const fkC = fkChildOf(C.rel.values()), fkS = fkChildOf(S.rel.values());
  const parentOf = (I: Items): Map<string, Set<string>> => {
    const m = new Map<string, Set<string>>();
    for (const r of I.rel.values()) for (const pr of r.fk) { const s = m.get(pr.parent) ?? new Set<string>(); s.add(r.id); m.set(pr.parent, s); }
    return m;
  };
  const parS = parentOf(S);
  for (const r of rows) {
    if (r.op === 'cover') continue;
    const p = parse(r.key);
    if (r.kind === 'relation') {
      const rv = C.rel.get(p.a) ?? S.rel.get(p.a) ?? T.rel.get(p.a);
      for (const id of rv ? [rv.from, rv.to] : []) { const e = eRow(id); if (!e) continue; add(r, 'of', e.key); if (e.op === 'revive') add(r, 'need', e.key); }
      // 엔터티와 같은 grp로 지워진 관계 = 엔터티와 함께 되살아남(지울 때 값 그대로)
      if (r.op === 'revive' && trashed(r.key)) {
        const g = grpOf(rels.get(p.a));
        for (const id of rv ? [rv.from, rv.to] : []) { const e = eRow(id); if (e && e.op === 'revive' && g && grpOf(ents.get(id)) === g) r.bound = e.key; }
      }
    }
    if (r.kind === 'attr' && !r.keep) {
      const e = eRow(p.a);
      if (e) { add(r, 'of', e.key); if (e.op === 'revive') add(r, 'need', e.key); }
      // FK 연결이 다른 속성 — 관계 행에 딸린다. 지금 없는 속성을 다시 만드는 행만 관계와 함께 간다(값 되돌림 행은 관계 때문에 강제로 고르지 않는다 — F-034)
      const rc = fkC.get(p.b), rs = fkS.get(p.b);
      if (rc !== rs) {
        for (const rid of [rc, rs]) if (rid) add(r, 'of', `R:${rid}`);
        if (r.op === 'revive' && rc && byKey.has(`R:${rc}`) && byKey.get(`R:${rc}`)!.op !== 'del') r.bound ??= `R:${rc}`;
      }
      // 지운 항목으로 보내는 속성이 남는 관계의 FK 컬럼(자식 · 부모)이면 그 관계 행을 먼저 골라야 한다(관계가 남으면 FK도 남는다). 관계 행이 없으면 적용할 수 없음
      if (r.op === 'del') {
        const hold = new Set<string>([...(rs ? [rs] : []), ...(parS.get(p.b) ?? [])]);
        for (const rid of hold) { if (byKey.has(`R:${rid}`)) { add(r, 'need', `R:${rid}`); add(r, 'of', `R:${rid}`); } else r.dead = true; }
      }
    }
    if (r.kind === 'layout' && !r.keep) {
      const v = byKey.get(`V:${p.a}`), e = eRow(p.b);
      if (v) { add(r, 'of', v.key); if (v.op === 'revive') add(r, 'need', v.key); }
      if (e) { add(r, 'of', e.key); if (e.op === 'revive') add(r, 'need', e.key); }
    }
    // 그 시점 뒤 생긴 보기(지운 항목으로)는 그 보기에 놓인 새 엔터티(지운 항목으로)가 남는 동안 남는다 — 엔터티를 남기면 보기 · 그 위치도 남음(목업 UX3-01 · T-P6-R04)
    if (r.kind === 'view' && r.op === 'del') {
      for (const pp of S.view.get(p.a)?.pos ?? []) { const e = eRow(pp.entity); if (e && e.op === 'del') { add(r, 'of', e.key); add(r, 'need', e.key); } }
    }
  }
  // 항목 키 · 엔터티를 지운 항목으로 보낼 때 함께 바뀌는 관계(deleteEntity — 같은 grp)
  const liveRelsOf = (eid: string): string[] => [...S.rel.values()].filter((x) => x.from === eid || x.to === eid).map((x) => x.id).sort();
  for (const r of rows) {
    const base = r.op === 'cover' ? parse(r.key.slice(2)) : parse(r.key);
    const items = new Set<string>();
    if (base.t === 'E') {
      items.add(base.a);
      if (r.op === 'del') { const im = liveRelsOf(base.a); r.impact = im; im.forEach((x) => items.add(x)); for (const a of S.attr.get(base.a)?.keys() ?? []) items.add(a); }
      if (r.op === 'revive' && trashed(`E:${base.a}`)) {
        const em = ents.get(base.a)!, g = grpOf(em), am = em.get('attrs');
        if (g && am instanceof Y.Map) (am as Y.Map<YMap>).forEach((a, aid) => { if (grpOf(a) === g) items.add(aid); });
      }
    } else if (base.t === 'A' || base.t === 'P') items.add(base.t === 'A' ? base.b : base.a);
    else items.add(base.a);
    r.items = [...items].sort();
  }
  // 남이 바꿈(§13.1 310줄 · BH-520) — 기본 해제 근거
  if (opt.changes) {
    for (const r of rows) {
      const who = new Set<string>();
      for (const k of r.items) for (const u of opt.changes.get(k)?.users ?? []) if (u !== opt.me) who.add(u);
      r.by = [...who].sort();
      r.other = who.size > 0;
    }
  }
  // 순서: 엔터티 · 속성 · 관계 · 배치 · 메모 · 보기, 딸린 행은 부모 바로 아래
  const ORD: CheckpointRowKind[] = ['entity', 'attr', 'relation', 'layout', 'memo', 'view'];
  const sorted = rows.slice().sort((a, b) => ORD.indexOf(a.kind) - ORD.indexOf(b.kind) || (a.key.startsWith('W:') ? 1 : 0) - (b.key.startsWith('W:') ? 1 : 0) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const out: CheckpointRow[] = [], put = new Set<CheckpointRow>();
  const place = (r: CheckpointRow): void => {
    if (put.has(r)) return;
    out.push(r); put.add(r);
    for (const x of sorted) if (!put.has(x) && x.of[0] === r.key) place(x);
  };
  for (const r of sorted) if (!r.of.length) place(r);
  for (const r of sorted) place(r);
  return out;
}

/** 행 → item_changes 키(안정 id) */
export function rowItemKeys(row: Pick<CheckpointRow, 'items'>): string[] {
  return [...row.items];
}

/* ---------- 종속 규칙 ---------- */

/**
 * 고른 키를 종속 규칙에 맞춘다(목업 checkpointPick 2315 ~ 2333 그대로 — 화면이 체크할 때마다 · 서버가 적용 직전에 부른다).
 * 고정점까지(횟수로 끊지 않음 · 안전 한도는 행 수 비례):
 *  ① need의 행을 고르지 않았으면 이 행도 뺀다 · dead 행은 뺀다
 *  ② 지운 항목으로 가는 관계: 양 끝의 ‘지운 항목으로’ 엔터티 행을 모두 골랐으면 함께 간다(forced). 한쪽이라도 남으면 관계도 남고 반대쪽 엔터티도 뺀다 —
 *     엔터티는 남기고 그 관계만 지우려면 관계 행을 직접 고른다(opt.lone)
 *  ③ bound 행은 그 행이 골라지면 함께(forced)
 * 고른 키 가운데 행에 없는 키는 버린다(dropped).
 */
export function checkpointPick(rows: readonly CheckpointRow[], keys: readonly string[], opt: { lone?: readonly string[] } = {}): CheckpointPickResult {
  const by = new Map(rows.map((r) => [r.key, r]));
  const S0 = new Set<string>();
  const forced = new Set<string>(), dropped = new Set<string>(), notes: Record<string, string> = {};
  for (const k of keys) { if (by.has(k)) S0.add(k); else dropped.add(k); }
  const nm = (k: string): string => by.get(k)?.name ?? '';
  const expl = new Set(opt.lone ?? []);
  const drop = (k: string, why: string): void => { if (S0.delete(k)) { dropped.add(k); forced.delete(k); } notes[k] = why; };
  const force = (k: string, why: string): void => { if (!S0.has(k)) { S0.add(k); forced.add(k); dropped.delete(k); } notes[k] = why; };
  const missOf = (r: CheckpointRow): string | undefined => r.need.find((k) => by.has(k) && !S0.has(k));
  const whyMiss = (k: string): string => (by.get(k)!.kind === 'relation' ? `관계 ‘${nm(k)}’이(가) 남아 함께 남김(FK 유지)` : `‘${nm(k)}’을(를) 고르지 않아 함께 남김`);
  for (let turn = 0, moved = true, cap = rows.length * 4 + 200; moved && turn < cap; turn++) {
    moved = false;
    for (const r of rows) {
      const miss = missOf(r);
      if (r.dead && S0.has(r.key)) { drop(r.key, '남는 관계의 FK 컬럼이라 되돌리지 않습니다'); moved = true; }
      if (miss && S0.has(r.key)) { drop(r.key, whyMiss(miss)); moved = true; }
      if (r.kind === 'relation' && r.op === 'del') {
        const delE = r.of.map((k) => by.get(k)).filter((e): e is CheckpointRow => !!e && e.kind === 'entity' && e.op === 'del');
        const on = delE.filter((e) => S0.has(e.key)), stay = delE.find((e) => !S0.has(e.key));
        if (delE.length && !stay) {
          if (!S0.has(r.key) && !miss) { force(r.key, `‘${on[0]!.name}’와(과) 함께 지운 항목으로 갑니다(따로 남길 수 없음)`); moved = true; }
        } else if (stay) {
          if (S0.has(r.key) && !expl.has(r.key)) { drop(r.key, `‘${stay.name}’을(를) 남겨 이 관계도 함께 남김(관계만 지우려면 이 행을 직접 고르세요)`); moved = true; }
          if (on.length && !S0.has(r.key)) { for (const e of on) drop(e.key, `‘${stay.name}’을(를) 남겨 관계 ‘${r.name}’도 남습니다 — 그래서 함께 남김(지우려면 그 관계 행을 먼저 고르세요)`); moved = true; }
        }
      }
      if (!miss && !r.dead && r.bound && by.has(r.bound) && S0.has(r.bound) && !S0.has(r.key)) {
        force(r.key, `‘${nm(r.bound)}’와(과) 함께 ${r.kind === 'relation' ? '되살아납니다(지울 때의 값 그대로)' : '돌아옵니다'}`); moved = true;
      }
    }
  }
  const lone = rows.filter((r) => r.kind === 'relation' && r.op === 'del' && S0.has(r.key)
    && r.of.some((k) => { const e = by.get(k); return !!e && e.kind === 'entity' && e.op === 'del' && !S0.has(k); })).map((r) => r.key);
  for (const k of Object.keys(notes)) if (!(forced.has(k) && S0.has(k)) && !(dropped.has(k) && !S0.has(k) && notes[k])) delete notes[k];
  for (const r of rows) { const miss = missOf(r); if (miss && !S0.has(r.key) && !notes[r.key]) notes[r.key] = whyMiss(miss); }
  for (const k of lone) notes[k] = '엔터티는 그대로 두고 이 관계만 지운 항목으로 보냅니다(자식 FK는 일반 속성으로 남음)';
  return { keys: rows.filter((r) => S0.has(r.key)).map((r) => r.key), forced: [...forced], dropped: [...dropped].sort(), lone, notes };
}

/** 기본 선택 — 내 편집 + 그 시점 뒤 아무도 안 바꾼 항목. 남이 바꾼 항목 · 딸린 행 · 기본 해제 행은 빼고 종속 규칙으로 맞춘다(§13.1 310줄 · BH-520) */
export function defaultPick(rows: readonly CheckpointRow[]): string[] {
  const by = new Map(rows.map((r) => [r.key, r]));
  const base = (r: CheckpointRow | undefined): boolean => !!r && !r.other && !r.keep && !r.dead;
  const on = new Set(rows.filter((r) => base(r) && [...r.of, ...r.need].every((k) => base(by.get(k)))).map((r) => r.key));
  // TP2406kc-05: 종속 규칙이 기본 해제 행을 강제로 끌어오면(bound · 함께 지운 관계) 그 행을 끌어온 상위 선택도 기본 해제 — 더 바뀌지 않을 때까지(선택은 줄기만 하므로 끝난다)
  for (;;) {
    const fx = checkpointPick(rows, [...on]);
    const pulled = fx.keys.filter((k) => !on.has(k) && !base(by.get(k)));
    if (pulled.length === 0) return fx.keys;
    const before = on.size;
    // 강제 선택이 이어진 사슬을 위로 따라가 처음 고른 행(on)을 찾아 해제한다 — 중간 행이 처음부터 on에 없던 경우도(수정 2 TP2406kc-05)
    const seen = new Set<string>();
    const up = (k: string): void => {
      if (seen.has(k)) return;
      seen.add(k);
      if (on.has(k)) { on.delete(k); return; }
      const r = by.get(k);
      if (!r) return;
      if (r.bound) up(r.bound);
      if (r.kind === 'relation' && r.op === 'del') for (const e of r.of) { const x = by.get(e); if (x && x.kind === 'entity' && x.op === 'del') up(e); }
    };
    for (const k of pulled) up(k);
    if (on.size === before) return fx.keys; // 끌어온 상위 선택을 찾지 못함 — 종속 규칙 결과 그대로(서버와 어긋나지 않게)
  }
}

/** 전체 되돌리기의 키 — 모든 행을 종속 규칙으로 맞춘 것(dead 행만 빠진다) */
export function allPick(rows: readonly CheckpointRow[]): string[] {
  return checkpointPick(rows, rows.map((r) => r.key), { lone: rows.filter((r) => r.kind === 'relation' && r.op === 'del').map((r) => r.key) }).keys;
}

/* ---------- 적용 ---------- */

const same = (a: unknown, b: unknown): boolean => canonicalize(a ?? null) === canonicalize(b ?? null);
/** 칸 맞추기 — undefined = 칸 없음(있으면 칸을 뗀다 — 항목 지움 아님) */
function setFields(m: YMap, want: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(want)) {
    if (v === undefined) { if (m.has(k)) m.delete(k); continue; }
    if (!same(m.get(k), v)) m.set(k, v);
  }
}
const OPT = <T>(v: T | undefined): T | undefined => v;
const entFields = (e: EntitySnap): Record<string, unknown> => ({
  name: e.name, phys: e.phys, desc: e.desc, ref: e.ref, imp: e.imp,
  xDiff: OPT(e.xDiff), reqDoc: OPT(e.reqDoc), term: OPT(e.term), ix: OPT(e.ix), uks: OPT(e.uks), ex: OPT(e.ex), exReason: OPT(e.exReason),
  cls: OPT(e.cls), sig: OPT(e.sig), // TP3012-04 — 비교가 보여 주는 칸은 적용도 쓴다(그 시점에 없으면 뗀다)
  lv: OPT(e.lv), ty: OPT(e.ty), sub: OPT(e.sub), lib: e.ref ? undefined : OPT(e.lib), // T-P5-403 W2 칸(스냅샷의 sub = 그 시점 살아 있던 하위 목록)
});
const attrFields = (a: AttrSnap): Record<string, unknown> => ({
  name: a.name, phys: a.phys, type: a.type, len: a.len, scale: a.scale, pk: a.pk, nn: a.nn, dom: a.dom, desc: a.desc, imp: a.imp,
  defaultValue: OPT(a.defaultValue), fkCand: OPT(a.fkCand), s: OPT(a.s), reqDoc: OPT(a.reqDoc), exReason: OPT(a.exReason), term: OPT(a.term),
  cand: OPT(a.cand), naReason: OPT(a.naReason), sig: OPT(a.sig), // TP3012-04
  sec: OPT(a.sec), codeId: OPT(a.codeId), // T-P3-802
});
const relFields = (r: RelationSnap): Record<string, unknown> => ({
  from: r.from, to: r.to, kind: r.kind, name: r.name, card: r.card, opt: r.opt, onDelete: r.onDelete, imp: r.imp, xg: OPT(r.xg), noFk: OPT(r.noFk),
});
const memoFields = (m: MemoSnap): Record<string, unknown> => ({ text: m.text, view: m.view, x: m.x, y: m.y, imp: m.imp });

/**
 * 고른 행만 그 시점 값으로 — 앞으로 가는 변경만(한 Y 트랜잭션 · 문서를 통째로 바꾸거나 새 Y.Doc을 만들지 않음 · 맵에서 항목을 지우지 않음, §13.1 309줄).
 *  · 그 시점에 없던 항목 = 제자리 지움(del {at, by, grp} — 같은 grp). 엔터티는 deleteEntity 규칙(이어진 관계도 같은 grp · 자식 FK 속성은 일반 속성으로 남김)
 *  · 지금 지운 항목에 같은 id가 있으면 지울 때 값 그대로 되살림(엔터티 = reviveEntity 규칙 — 같은 grp 속성도) · 관계는 양 끝이 살아 있을 때만
 *  · 값 되돌림 = 그 항목의 칸만 · 관계 행을 적용하면 FK 연결(fk 짝)만 그 시점대로(fkSync — 다른 관계의 FK 컬럼은 빼앗지 않음)
 *  · 남는 관계의 FK 컬럼(자식 · 부모)을 없애려던 속성은 적용하지 않고 guard로
 * 호출자가 묶음 build 안에서(작업용 사본) 부른다. keys는 checkpointPick으로 맞춘 키를 준다.
 */
export function checkpointApply(doc: Y.Doc, cp: Snapshot | LiveItems, keys: readonly string[], o: { grp: string; by: string; at: string }, origin?: unknown): CheckpointApplyResult {
  const C = itemsOf(cp);
  const ents = entitiesMap(doc), rels = relationsMap(doc), views = viewsMap(doc), memos = memosMap(doc);
  const mark: DelMark = { at: o.at, by: o.by, grp: o.grp };
  const keySet = new Set(keys);
  const done: string[] = [], skip: string[] = [], guard: string[] = [];
  const liveAttr = (e: string, a: string): YMap | undefined => { const m = isLive(ents.get(e)) ? attrsOf(doc, e)?.get(a) : undefined; return isLive(m) ? m : undefined; };
  const inOtherFk = (child: string, rid: string): boolean => {
    let hit = false;
    rels.forEach((r, id) => { if (hit || id === rid || !isLive(r)) return; const fk = r.get('fk'); if (fk instanceof Y.Map && (fk as Y.Map<unknown>).has(child)) hit = true; });
    return hit;
  };
  /** 관계의 FK 연결(fk 짝)을 그 시점대로 — 양 끝에 살아 있는 속성만 · 다른 관계의 FK 컬럼은 빼앗지 않는다. 자식 속성의 다른 값은 건드리지 않는다 */
  // TP2406kc-04: FK 짝은 고른 관계를 모두 처리한 뒤 최종 상태로 한 번에 맞춘다(관계 처리 순서와 상관없음) — ① 고른 관계마다 그 시점에 없던 짝을 떼고 ② 그 시점 짝을 단다
  const syncRels = new Set<string>();
  const fkSync = (rid: string): void => { syncRels.add(rid); };
  const fkOf = (rid: string): Y.Map<string> | null => {
    const r = rels.get(rid);
    if (!C.rel.has(rid) || !isLive(r)) return null;
    let fk = r.get('fk');
    if (!(fk instanceof Y.Map)) { fk = new Y.Map<string>(); r.set('fk', fk); }
    return fk as Y.Map<string>;
  };
  const fkSyncAll = (): void => {
    const ids = [...syncRels].sort();
    for (const rid of ids) {
      const m = fkOf(rid);
      if (!m) continue;
      const cpPairs = new Map(C.rel.get(rid)!.fk.map((p) => [p.child, p.parent]));
      for (const child of [...m.keys()]) if (cpPairs.get(child) !== m.get(child)) m.delete(child);
    }
    for (const rid of ids) {
      const m = fkOf(rid), rc = C.rel.get(rid);
      if (!m || !rc) continue;
      for (const p of rc.fk) if (liveAttr(rc.to, p.child) && liveAttr(rc.from, p.parent) && !inOtherFk(p.child, rid) && m.get(p.child) !== p.parent) m.set(p.child, p.parent);
    }
  };
  /** 지금 살아 있는 관계 가운데 이 속성을 FK 짝(자식 · 부모)으로 가진 것 */
  const holdingRels = (e: string, a: string): string[] => {
    const out: string[] = [];
    rels.forEach((r, id) => {
      if (!isLive(r)) return;
      const fk = r.get('fk');
      if (!(fk instanceof Y.Map)) return;
      let hit = false;
      (fk as Y.Map<unknown>).forEach((parent, child) => { if ((child === a && r.get('to') === e) || (parent === a && r.get('from') === e)) hit = true; });
      if (hit) out.push(id);
    });
    return out;
  };
  const ORD = ['E', 'A', 'R', 'V', 'P', 'M', 'W'];
  const sorted = [...keySet].sort((a, b) => ORD.indexOf(a[0]!) - ORD.indexOf(b[0]!) || (a < b ? -1 : a > b ? 1 : 0));
  const wentWith = (m: unknown): boolean => grpOf(m) === o.grp;

  doc.transact(() => {
    for (const k of sorted) {
      const cover = k.startsWith('W:');
      const p = parse(cover ? k.slice(2) : k);
      const ok = (): void => { done.push(k); };
      const no = (): void => { skip.push(k); };
      if (p.t === 'E') {
        const ce = C.ent.get(p.a), cur = ents.get(p.a);
        if (cover) { if (ce && isLive(cur)) { setFields(cur, entFields(ce)); ok(); } else no(); continue; }
        if (ce && isLive(cur)) { setFields(cur, entFields(ce)); ok(); }
        else if (ce && cur instanceof Y.Map) {
          // 지울 때 값 그대로 + 같은 grp로 함께 지운 속성
          const em = cur as YMap, g = grpOf(em);
          em.delete('del');
          const am = em.get('attrs');
          if (g && am instanceof Y.Map) (am as Y.Map<YMap>).forEach((a) => { if (grpOf(a) === g) a.delete('del'); });
          ok();
        } else if (ce && cur === undefined) {
          addEntity(doc, { ...ce, attrs: ce.attrs.map((a, i) => ({ ...a, ord: i + 1 })) });
          views.forEach((v, vid) => {
            const cv = C.view.get(vid), pos = v.get('pos');
            const at = cv?.pos.find((x) => x.entity === p.a);
            if (isLive(v) && at && pos instanceof Y.Map) (pos as Y.Map<unknown>).set(p.a, { x: at.x, y: at.y });
          });
          ok();
        } else if (!ce && isLive(cur)) {
          const em = cur as YMap;
          em.set('del', mark);
          // TP2406kc-03: 살아 있던 소속 속성도 같은 grp로(먼저 지운 속성의 grp는 그대로) — 이 엔터티를 다시 되살리면 함께 돌아온다
          const am = em.get('attrs');
          if (am instanceof Y.Map) (am as Y.Map<YMap>).forEach((a) => { if (isLive(a)) a.set('del', mark); });
          rels.forEach((r) => { if (isLive(r) && (r.get('from') === p.a || r.get('to') === p.a)) r.set('del', mark); });
          ok();
        } else no();
        continue;
      }
      if (p.t === 'A') {
        const em = ents.get(p.a);
        if (!isLive(em)) { if (wentWith(em)) ok(); else no(); continue; }
        const am = em.get('attrs') as Y.Map<YMap> | undefined;
        const ca = C.attr.get(p.a)?.get(p.b), cur = am?.get(p.b);
        if (cover) { if (ca && isLive(cur)) { setFields(cur, attrFields(ca)); ok(); } else no(); continue; }
        if (ca && isLive(cur)) { setFields(cur, attrFields(ca)); ok(); }
        else if (ca && cur instanceof Y.Map) { cur.delete('del'); ok(); }
        else if (ca && cur === undefined && am instanceof Y.Map) {
          const idx = C.ent.get(p.a)!.attrs.findIndex((x) => x.id === p.b);
          const prev = C.ent.get(p.a)!.attrs.slice(0, idx).map((x) => am.get(x.id)).filter((x): x is YMap => x instanceof Y.Map);
          const lo = prev.length ? Math.max(...prev.map((x) => Number(x.get('ord')) || 0)) : 0;
          let hi = Infinity;
          am.forEach((x) => { const v = Number(x.get('ord')); if (Number.isFinite(v) && v > lo && v < hi) hi = v; });
          addAttr(doc, p.a, { ...ca, ord: hi === Infinity ? lo + 1 : (lo + hi) / 2 });
          ok();
        } else if (!ca && isLive(cur)) {
          // 남는 관계의 FK 컬럼이면 적용하지 않는다 — 그 관계 행을 함께 고르고 그 시점 관계가 이 속성을 FK로 쓰지 않을 때만
          const hold = holdingRels(p.a, p.b).filter((rid) => !(keySet.has(`R:${rid}`) && !(C.rel.get(rid)?.fk ?? []).some((x) => x.child === p.b || x.parent === p.b)));
          if (hold.length) { guard.push(k); no(); continue; }
          cur.set('del', mark); ok();
        } else no();
        continue;
      }
      if (p.t === 'R') {
        const cr = C.rel.get(p.a), cur = rels.get(p.a);
        const endsLive = (r: RelationSnap): boolean => isLive(ents.get(r.from)) && isLive(ents.get(r.to));
        if (cover) { if (cr && isLive(cur) && endsLive(cr)) { setFields(cur, relFields(cr)); fkSync(p.a); ok(); } else no(); continue; }
        if (cr && isLive(cur)) { if (!endsLive(cr)) { no(); continue; } setFields(cur, relFields(cr)); fkSync(p.a); ok(); }
        else if (cr && cur instanceof Y.Map) {
          const from = String(cur.get('from')), to = String(cur.get('to'));
          if (isLive(ents.get(from)) && isLive(ents.get(to))) { cur.delete('del'); ok(); } else no();
        } else if (cr && cur === undefined) {
          if (!endsLive(cr)) { no(); continue; }
          addRelation(doc, { ...cr, fk: [] });
          fkSync(p.a);
          ok();
        } else if (!cr && isLive(cur)) { cur.set('del', mark); ok(); }
        else if (!cr && cur instanceof Y.Map && wentWith(cur)) ok();
        else no();
        continue;
      }
      if (p.t === 'V') {
        const cv = C.view.get(p.a), cur = views.get(p.a);
        if (cover) { if (cv && isLive(cur)) { setFields(cur, { name: cv.name, imp: cv.imp }); ok(); } else no(); continue; }
        if (cv && isLive(cur)) { setFields(cur, { name: cv.name, imp: cv.imp }); ok(); }
        else if (cv && cur instanceof Y.Map) { cur.delete('del'); ok(); }
        else if (cv && cur === undefined) { addView(doc, { ...cv, pos: cv.pos.filter((x) => isLive(ents.get(x.entity))) }); ok(); }
        else if (!cv && isLive(cur)) { cur.set('del', mark); ok(); }
        else no();
        continue;
      }
      if (p.t === 'P') {
        const v = views.get(p.a), pos = isLive(v) ? v.get('pos') : undefined;
        if (!(pos instanceof Y.Map) || !isLive(ents.get(p.b))) { no(); continue; }
        const at = C.view.get(p.a)?.pos.find((x) => x.entity === p.b);
        const pm = pos as Y.Map<unknown>;
        if (at) { if (!same(pm.get(p.b), { x: at.x, y: at.y })) pm.set(p.b, { x: at.x, y: at.y }); }
        else if (pm.has(p.b)) pm.delete(p.b);
        ok();
        continue;
      }
      if (p.t === 'M') {
        const cm = C.memo.get(p.a), cur = memos.get(p.a);
        if (cover) { if (cm && isLive(cur)) { setFields(cur, memoFields(cm)); ok(); } else no(); continue; }
        if (cm && isLive(cur)) { setFields(cur, memoFields(cm)); ok(); }
        else if (cm && cur instanceof Y.Map) { cur.delete('del'); ok(); }
        else if (cm && cur === undefined) { addMemo(doc, cm); ok(); }
        else if (!cm && isLive(cur)) { cur.set('del', mark); ok(); }
        else no();
        continue;
      }
      no();
    }
    fkSyncAll();
  }, origin);
  return { done, skip, guard };
}

/* ---------- 요약 수 ---------- */

/** 시점 요약 수(@neodb/domain CheckpointStats와 같은 모양) — 지운 항목 제외(liveItems 기준). 관계는 살아 있는 관계 수 */
export interface CheckpointStatsValue { entities: number; attrs: number; relations: number }

/** 문서 또는 스냅샷의 엔터티 · 속성 · 관계 수(지운 항목 제외). 문서는 스냅샷을 만들지 않고 센다(저장 흐름을 늦추지 않게) */
export function checkpointStats(src: Y.Doc | LiveItems): CheckpointStatsValue {
  if (!(src instanceof Y.Doc)) return { entities: src.entities.length, attrs: src.entities.reduce((s, e) => s + e.attrs.length, 0), relations: src.relations.length };
  let entities = 0, attrs = 0, relations = 0;
  entitiesMap(src).forEach((e) => {
    if (!isLive(e)) return;
    entities++;
    const am = e.get('attrs');
    if (am instanceof Y.Map) (am as Y.Map<YMap>).forEach((a) => { if (isLive(a)) attrs++; });
  });
  relationsMap(src).forEach((r) => { if (isLive(r)) relations++; });
  return { entities, attrs, relations };
}
