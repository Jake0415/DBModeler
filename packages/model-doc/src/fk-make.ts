// 관계 FK 만들기(T-P3-012 · F-756 — BH-model-409 · 410 트리 [FK 만들기]) — ‘관계는 있고 FK가 없는’ 관계에 부모 키를 자식 FK로 만든다.
// 계획은 fkplan.ts 모양(FkPlan) 그대로: relationFkPlan이 지금 문서로 기본 계획(겹침 해소 포함)을 만들고, 화면은 해소 창에서 고칠 수 있다.
// createRelationFk는 계획을 문서와 다시 맞춰 보고(§13.1 동료 편집 보호 — 대상이 바뀌었으면 적용 없이 이유) 한 Y 트랜잭션으로 적용한다.
import * as Y from 'yjs';
import { attrsOf, entitiesMap, relationsMap, type YMap } from './doc.js';
import { applyFkPlan, attrExpect, type ApplyResult, type FkPlan, type FkPlanRow } from './fkplan.js';
import { isLive } from './snapshot.js';
import { newId } from './schema.js';

/** 미리보기 당시 관계 — 적용 직전 문서와 다르면 stale(TP3012-02). keys = 부모 PK 속성 id(PK 순서) */
export interface RelationFkBasis { relation: string; from: string; to: string; kind: string; keys: string[] }
/** relationFkPlan이 만든 계획 — basis를 함께 담는다(기존 관계 행에 basis가 없으면 createRelationFk가 쓰지 않고 stale — TP3012-R1-02) */
export interface RelationFkPlan extends FkPlan { basis?: RelationFkBasis[] }

export type RelationFkPlanResult =
  /** clashes = 자식에 이름 · 물리명이 같은 속성이 있어 해소한 행 번호(use = 그 속성을 FK로 · new = 새 이름) — 화면이 해소 창을 띄울 근거 */
  | { ok: true; plan: RelationFkPlan; clashes: number[] }
  /** gone 관계 · 끝 엔터티가 없거나 지움 · mn M:N 관계(FK 없음) · has-fk 이미 FK 짝이 있음 · no-key 부모에 식별자(PK)가 없음 */
  | { ok: false; reason: 'gone' | 'mn' | 'has-fk' | 'no-key' };

const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();
const physKey = (v: unknown) => { const n = norm(v); return n === '' || n === '—' ? null : n; };
const liveAttrList = (doc: Y.Doc, entity: string): YMap[] => {
  const out: YMap[] = [];
  attrsOf(doc, entity)?.forEach((a) => { if (isLive(a)) out.push(a); });
  return out.sort((x, y) => Number(x.get('ord') ?? 0) - Number(y.get('ord') ?? 0) || (String(x.get('id')) < String(y.get('id')) ? -1 : 1));
};

/** 살아 있는 FK 짝(양쪽 속성이 살아 있음) 수 — liveItems와 같은 판단 */
function liveFkCount(doc: Y.Doc, r: YMap): number {
  const fk = r.get('fk');
  if (!(fk instanceof Y.Map)) return 0;
  const child = new Set(liveAttrList(doc, String(r.get('to'))).map((a) => String(a.get('id'))));
  const parent = new Set(liveAttrList(doc, String(r.get('from'))).map((a) => String(a.get('id'))));
  let n = 0;
  (fk as Y.Map<unknown>).forEach((p, c) => { if (typeof p === 'string' && child.has(c) && parent.has(p)) n++; });
  return n;
}

/** 이미 어떤 살아 있는 관계의 FK인 자식 속성(엔터티|속성) */
function takenChildren(doc: Y.Doc): Set<string> {
  const out = new Set<string>();
  relationsMap(doc).forEach((r) => {
    const fk = r.get('fk');
    if (isLive(r) && fk instanceof Y.Map) (fk as Y.Map<unknown>).forEach((_p, c) => out.add(`${String(r.get('to'))}|${c}`));
  });
  return out;
}

/**
 * 기본 FK 계획 — 부모 PK마다 한 행(PK 순서). 식별 관계(재귀 제외)면 자식 PK 묶음에 넣는다.
 * 겹침(자식에 이름 또는 물리명이 같은 속성): 쓸 수 있으면 use(그 속성을 FK로 — 이미 다른 관계의 FK이거나, 비식별인데 자식 PK면 못 씀),
 * 못 쓰면 new(이름 · 물리명 끝에 _2, _3 …). 새 속성 id는 opts.newId(없으면 UUID).
 */
export function relationFkPlan(doc: Y.Doc, relationId: string, opts: { newId?: () => string } = {}): RelationFkPlanResult {
  const r = relationsMap(doc).get(relationId);
  if (!isLive(r)) return { ok: false, reason: 'gone' };
  const from = String(r.get('from')), to = String(r.get('to'));
  if (!isLive(entitiesMap(doc).get(from)) || !isLive(entitiesMap(doc).get(to))) return { ok: false, reason: 'gone' };
  if (r.get('kind') === 'mn') return { ok: false, reason: 'mn' };
  if (liveFkCount(doc, r) > 0) return { ok: false, reason: 'has-fk' };
  const keys = liveAttrList(doc, from).filter((a) => a.get('pk') === true);
  if (!keys.length) return { ok: false, reason: 'no-key' };
  const idr = r.get('kind') === 'id' && from !== to;
  const mk = opts.newId ?? newId;
  const child = liveAttrList(doc, to);
  const taken = takenChildren(doc);
  const names = new Set(child.map((a) => norm(a.get('name')))), physes = new Set(child.map((a) => physKey(a.get('phys'))).filter((x): x is string => x !== null));
  const usedHere = new Set<string>();
  const rows: FkPlanRow[] = [];
  const clashes: number[] = [];
  keys.forEach((key, i) => {
    const pid = String(key.get('id')), name = String(key.get('name') ?? '').trim(), phys = String(key.get('phys') ?? '');
    const parent = { attr: pid, expect: attrExpect(doc, from, pid)! };
    const n = norm(name), p = physKey(phys);
    const hit = child.find((a) => norm(a.get('name')) === n || (p !== null && physKey(a.get('phys')) === p));
    const base = { relation: relationId, parent, ...(idr ? { pk: true } : {}) };
    if (!hit) {
      rows.push({ ...base, choice: 'auto', make: { id: mk(), name, phys } });
      names.add(n); if (p) physes.add(p);
      return;
    }
    clashes.push(i);
    const hid = String(hit.get('id'));
    const usable = !taken.has(`${to}|${hid}`) && !usedHere.has(hid) && (hit.get('pk') !== true || idr) && hid !== pid;
    if (usable) {
      usedHere.add(hid);
      rows.push({ ...base, choice: 'use', use: { attr: hid, expect: attrExpect(doc, to, hid)! } });
      return;
    }
    let k = 2;
    while (names.has(norm(`${name}_${k}`)) || (p !== null && physes.has(`${p}_${k}`))) k++;
    const nn = `${name}_${k}`, np = p === null ? phys : `${phys}_${k}`;
    names.add(norm(nn)); if (p !== null) physes.add(norm(np));
    rows.push({ ...base, choice: 'new', make: { id: mk(), name: nn, phys: np } });
  });
  const basis: RelationFkBasis = { relation: relationId, from, to, kind: String(r.get('kind')), keys: keys.map((a) => String(a.get('id'))) };
  return { ok: true, plan: { rows, basis: [basis] }, clashes };
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && [...a].sort().join('\u0000') === [...b].sort().join('\u0000');

/**
 * 관계가 미리보기 뒤 바뀌었는가(TP3012-02 — §13.1 동료 편집 보호) — 바뀌었으면 이유, 아니면 null.
 * 지금 문서: M:N이 됨 · 부모 PK 집합 ≠ 계획 행의 부모 키 · 식별 여부 ≠ 행의 PK 묶음 표시. basis(필수 — 없으면 근거 없음 이유)의 양 끝 · 종류 · 부모 PK 집합도 그때와 같아야 한다.
 * 관계가 없거나 지웠으면 null(applyFkPlan이 gone으로 거절).
 */
function relationChanged(doc: Y.Doc, relationId: string, rows: readonly FkPlanRow[], basis: RelationFkBasis | undefined): string | null {
  const r = relationsMap(doc).get(relationId);
  if (!isLive(r)) return null;
  // 기존 관계는 미리보기 근거 필수(TP3012-R1-02) — 근거 없는 계획으로는 자식 끝 · nonid↔one 변경을 대조할 수 없다
  if (!basis) return '미리보기 근거(관계 정보)가 없습니다';
  const from = String(r.get('from')), to = String(r.get('to')), kind = String(r.get('kind'));
  if (basis.from !== from || basis.to !== to) return '관계의 양 끝이 그사이 바뀌었습니다';
  if (kind === 'mn' || basis.kind !== kind) return '관계 종류가 그사이 바뀌었습니다';
  const keys = liveAttrList(doc, from).filter((a) => a.get('pk') === true).map((a) => String(a.get('id')));
  if (!sameSet(keys, rows.map((x) => x.parent.attr)) || !sameSet(keys, basis.keys)) return '부모 키(PK) 구성이 그사이 바뀌었습니다';
  const idr = kind === 'id' && from !== to;
  if (rows.some((x) => (x.pk === true) !== idr)) return '관계의 식별 여부가 그사이 바뀌었습니다';
  return null;
}

/**
 * FK 만들기 실행 — 계획의 관계마다 아직 FK 짝이 없는지 다시 보고(동료가 그새 FK를 만들었으면 ‘exists’), applyFkPlan으로 한 Y 트랜잭션 적용.
 * 부모 키 · 사용할 속성이 미리보기 뒤 바뀌었으면 stale, 지워졌으면 gone — 어느 경우든 문서는 그대로다.
 */
export function createRelationFk(doc: Y.Doc, plan: FkPlan | RelationFkPlan, origin?: unknown): ApplyResult {
  const seen = new Set<string>();
  const made = new Set((plan.relations ?? []).map((x) => x.id));
  const basis = (plan as RelationFkPlan).basis ?? [];
  for (const row of plan.rows) {
    if (seen.has(row.relation)) continue;
    seen.add(row.relation);
    if (!made.has(row.relation)) {
      const why = relationChanged(doc, row.relation, plan.rows.filter((x) => x.relation === row.relation), basis.find((b) => b.relation === row.relation));
      if (why) return { ok: false, issues: [{ row: plan.rows.indexOf(row), code: 'stale', path: 'relation', message: `${why} — 다시 확인하세요` }] };
    }
    const r = relationsMap(doc).get(row.relation);
    if (isLive(r) && liveFkCount(doc, r) > 0) {
      return { ok: false, issues: [{ row: plan.rows.indexOf(row), code: 'exists', path: 'relation', message: `관계 ${row.relation}에 그사이 FK가 생겼습니다 — 다시 확인하세요` }] };
    }
  }
  return applyFkPlan(doc, plan, origin);
}
