// 중복 속성 해소 결과 적용(M-1 · LG-R07 · 18 §1-1 · §5) — 해소 창의 선택(목업 fkPlan 행 모양을 안정 id로 옮긴 계획)을
// 문서와 맞춰 본 뒤(동료 편집 보호 §13.1) 한 Y 트랜잭션으로 적용한다. 겹침 = 논리명 또는 물리명(대소문자 · 앞뒤 공백 무시, 16:157).
import * as Y from 'yjs';
import { addRelation, attrsOf, entitiesMap, lastOrd, makeAttr, relationsMap, type YMap } from './doc.js';
import { transactAtomic } from './atomic.js';
import { isLive } from './snapshot.js';
import type { RelationInput } from './schema.js';

/** 미리보기 당시 값 — 적용 직전 문서와 다르면 ‘stale’(재검토). 그 행의 적용이 읽거나 바꾸는 칸 중 준 칸만 비교한다(parentNeed · useNeed). */
export interface AttrExpect {
  name?: string; phys?: string; type?: string | null; len?: number | null; scale?: number | null; pk?: boolean;
  dom?: string | null; nn?: boolean; ord?: number; desc?: string;
}

/** 지금 문서의 속성 상태 — 미리보기 때 계획의 expect로 담는다(TP2402-04). 없거나 지운 속성이면 undefined. */
export function attrExpect(doc: Y.Doc, entity: string, attr: string): Required<AttrExpect> | undefined {
  const a = attrsOf(doc, entity)?.get(attr);
  if (!a || !isLive(a)) return undefined;
  return Object.fromEntries(EXPECT_KEYS.map((k) => [k, cur(a, k)])) as unknown as Required<AttrExpect>;
}

export interface FkPlanRow {
  /** 키가 지나가는 관계(계획이 새로 만드는 관계 또는 문서의 관계 — 식별 관계로 이어지는 행) */
  relation: string;
  /** 부모 키 속성(관계의 from 엔터티 안, 또는 이 계획의 앞 행이 만든 속성) */
  parent: { attr: string; expect?: AttrExpect };
  /** auto = 겹침 없이 부모 키 이름 그대로 · new = 새 이름(역할명) · use = 기존 속성을 FK로 사용 */
  choice: 'auto' | 'new' | 'use';
  use?: { attr: string; expect?: AttrExpect };
  /** auto · new: 만들 속성(id는 호출자가 발급 — 안정 id) */
  make?: { id: string; name: string; phys: string };
  /** 식별 관계 — 자식 PK 묶음에 들어간다(필수도 켜짐) */
  pk?: boolean;
  nn?: boolean;
}
export interface FkPlan {
  /** 이 계획이 만드는 관계(관계 만들기 · 두 번째 관계 등). id는 호출자가 발급. */
  relations?: (RelationInput & { id: string })[];
  rows: FkPlanRow[];
}

/** key = 키 규칙 위반(비식별 관계가 자식 PK를 FK로 씀 · PK 묶음에 넣음 · 기존 PK의 필수를 끔 — 목업 fkPlan 864 ~ 865) */
export type PlanIssueCode = 'gone' | 'stale' | 'clash' | 'taken' | 'exists' | 'format' | 'key';
export interface PlanIssue { row: number | null; code: PlanIssueCode; path: string; message: string }
export type ApplyResult = { ok: true; relations: string[]; used: string[]; made: string[] } | { ok: false; issues: PlanIssue[] };

const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();
const physKey = (v: unknown) => { const n = norm(v); return n === '' || n === '—' ? null : n; };
const EXPECT_KEYS = ['name', 'phys', 'type', 'len', 'scale', 'pk', 'dom', 'nn', 'ord', 'desc'] as const;
type ExpectKey = (typeof EXPECT_KEYS)[number];
/**
 * 적용이 읽거나 바꾸는 칸 — 계획의 expect에 반드시 담고(TP2402-04 · R01), 적용 직전에는 **이 칸만** 비교한다(설계 §13.1 — 바꿀 필드의 이전 값,
 * TP2402-S01). 그 밖의 칸(동료가 고친 설명 · 순번 등)은 미리보기 상태에 들어 있어도 비교하지 않고 보존한다.
 * - 이름 · 물리명 · PK: 해소 판단의 근거(겹침 · 키 규칙) — 모든 행
 * - 자료형 · 길이 · 소수 · 도메인: 부모 키에서 복사(auto · new) 또는 사용할 속성에 덮어씀(use)
 * - 부모 키 설명(desc): auto · new 행만 — 정의가 키와 함께 간다(목업 fkApply 898). use 행은 기존 속성의 이름 · 정의를 그대로 둔다(887)
 * - 사용할 속성 필수(nn): 행이 필수를 정하거나 PK 묶음에 넣을 때만 · 순번(ord): PK 묶음에 넣을 때만(pkOrd로 옮김)
 */
const BASE_NEED = ['name', 'phys', 'type', 'len', 'scale', 'pk', 'dom'] as const satisfies readonly ExpectKey[];
const parentNeed = (row: FkPlanRow): ExpectKey[] => (row.choice === 'use' ? [...BASE_NEED] : [...BASE_NEED, 'desc']);
/** promote = 이 행이 PK가 아닌 속성을 PK 묶음에 넣는다(실제 승격) — 이미 PK면 적용이 ord · nn을 쓰지 않으므로 비교하지 않는다(F-290) */
const useNeed = (row: FkPlanRow, promote: boolean): ExpectKey[] => [
  ...BASE_NEED, ...(row.nn !== undefined || promote ? (['nn'] as const) : []), ...(promote ? (['ord'] as const) : []),
];

function liveAttrs(doc: Y.Doc, entity: string): Map<string, YMap> {
  const out = new Map<string, YMap>();
  attrsOf(doc, entity)?.forEach((a, id) => { if (isLive(a)) out.set(id, a); });
  return out;
}

/**
 * 속성 칸의 정규화된 값 — 미리보기(attrExpect)와 적용 직전 비교(differs)가 **같은 함수**를 쓴다(TP2402-R02).
 * 문자열 칸(name · phys · desc)은 생략 = '' (validate: phys · desc 선택, makeAttr 기본값 ''), 참 거짓은 생략 = false, 나머지는 생략 = null.
 */
function cur(a: YMap, k: ExpectKey): string | number | boolean | null {
  const v = a.get(k);
  if (k === 'pk' || k === 'nn') return v === true;
  if (k === 'name' || k === 'phys' || k === 'desc') return String(v ?? '');
  return (v ?? null) as string | number | null;
}
function differs(a: YMap, expect: AttrExpect | undefined, keys: readonly ExpectKey[]): string[] {
  if (!expect) return [];
  return keys.filter((k) => expect[k] !== undefined && cur(a, k) !== expect[k]);
}
const missing = (expect: AttrExpect | undefined, need: readonly ExpectKey[]) => need.filter((k) => !expect || expect[k] === undefined);

/** 계획이 지금 문서와 맞는지 — 빈 배열이면 적용할 수 있다. 문서는 바꾸지 않는다. */
export function checkFkPlan(doc: Y.Doc, plan: FkPlan): PlanIssue[] {
  const issues: PlanIssue[] = [];
  const add = (row: number | null, code: PlanIssueCode, path: string, message: string) => issues.push({ row, code, path, message });
  const ents = entitiesMap(doc);
  const liveEnt = (id: string) => isLive(ents.get(id));
  const rels = new Map<string, { from: string; to: string; kind: unknown }>();
  relationsMap(doc).forEach((r, id) => { if (isLive(r)) rels.set(id, { from: String(r.get('from')), to: String(r.get('to')), kind: r.get('kind') }); });
  // 이미 어떤 살아 있는 관계의 FK인 자식 속성(한 컬럼은 관계 하나의 FK만)
  const taken = new Set<string>();
  relationsMap(doc).forEach((r) => {
    const fk = r.get('fk');
    if (isLive(r) && fk instanceof Y.Map) (fk as Y.Map<unknown>).forEach((_p, child) => taken.add(`${String(r.get('to'))}|${child}`));
  });

  const planned = new Set<string>();
  (plan.relations ?? []).forEach((r, i) => {
    const first = !planned.has(r.id);
    if (relationsMap(doc).has(r.id)) add(null, 'exists', `relations[${i}].id`, `관계 ${r.id}가 이미 있습니다`);
    else if (!first) add(null, 'exists', `relations[${i}].id`, `관계 ${r.id}가 이 계획에 두 번 있습니다`);
    planned.add(r.id);
    for (const side of ['from', 'to'] as const) if (!liveEnt(r[side])) add(null, 'gone', `relations[${i}].${side}`, `엔터티 ${r[side]}가 없거나 지워졌습니다`);
    if (first) rels.set(r.id, { from: r.from, to: r.to, kind: r.kind });
  });

  const made = new Map<string, { entity: string; name: string; phys: string | null }>();
  const used = new Set<string>();
  plan.rows.forEach((row, i) => {
    const rel = rels.get(row.relation);
    if (!rel) { add(i, 'gone', 'relation', `관계 ${row.relation}가 없거나 지워졌습니다`); return; }
    if (!liveEnt(rel.from) || !liveEnt(rel.to)) { add(i, 'gone', 'relation', `관계 ${row.relation}의 끝 엔터티가 지워졌습니다`); return; }
    const parentAttrs = liveAttrs(doc, rel.from), childAttrs = liveAttrs(doc, rel.to);
    const pa = parentAttrs.get(row.parent.attr), pm = made.get(row.parent.attr);
    if (!pa && !(pm && pm.entity === rel.from)) add(i, 'gone', 'parent', `부모 키 ${row.parent.attr}가 ${rel.from}에 없습니다`);
    else if (pa) {
      const keys = parentNeed(row);
      const need = missing(row.parent.expect, keys);
      if (need.length) add(i, 'format', 'parent', `부모 키의 미리보기 상태가 없습니다(${need.join(' · ')})`);
      const d = differs(pa, row.parent.expect, keys); if (d.length) add(i, 'stale', 'parent', `부모 키가 그사이 바뀌었습니다(${d.join(' · ')})`);
    }
    // 식별 관계(재귀 제외)만 자식 PK 묶음에 들어간다(목업 idr = k === 'id' && !self)
    const idr = rel.kind === 'id' && rel.from !== rel.to;
    if (row.pk && !idr) add(i, 'key', 'pk', '비식별 관계(또는 재귀 관계)의 FK는 PK 묶음에 넣을 수 없습니다');

    if (row.choice === 'use') {
      const u = row.use;
      if (!u) { add(i, 'format', 'use', 'use 행에 사용할 속성이 없습니다'); return; }
      const x = childAttrs.get(u.attr);
      if (!x) { add(i, 'gone', 'use', `사용할 속성 ${u.attr}가 ${rel.to}에 없거나 지워졌습니다`); return; }
      // 승격 여부는 미리보기 당시 PK(없으면 지금 PK)로 — PK가 그사이 바뀌었으면 pk 칸 비교가 stale로 잡는다
      const wasPk = u.expect?.pk ?? (x.get('pk') === true);
      const keys = useNeed(row, !!row.pk && !wasPk);
      const need = missing(u.expect, keys);
      if (need.length) add(i, 'format', 'use', `사용할 속성의 미리보기 상태가 없습니다(${need.join(' · ')})`);
      const d = differs(x, u.expect, keys);
      if (d.length) add(i, 'stale', 'use', `사용할 속성이 그사이 바뀌었습니다(${d.join(' · ')})`);
      if (x.get('pk') === true) {
        if (!idr) add(i, 'key', 'use', `${rel.to}의 식별자(PK)입니다 — 비식별 관계의 FK로 쓸 수 없습니다`);
        else if (row.nn === false) add(i, 'key', 'nn', '식별자(PK)의 필수 여부를 끌 수 없습니다');
      }
      const k = `${rel.to}|${u.attr}`;
      if (taken.has(k) || used.has(k)) add(i, 'taken', 'use', '이미 다른 관계(또는 이 계획의 다른 행)의 FK입니다 — 한 컬럼은 관계 하나의 FK만 됩니다');
      used.add(k);
      return;
    }
    const m = row.make;
    if (!m || typeof m.id !== 'string' || !m.id || typeof m.name !== 'string' || typeof m.phys !== 'string') {
      add(i, 'format', 'make', `${row.choice} 행에 만들 속성(id · 이름 · 물리명)이 없습니다`); return;
    }
    if (attrsOf(doc, rel.to)?.has(m.id) || made.has(m.id)) add(i, 'exists', 'make.id', `속성 id ${m.id}가 이미 있습니다`);
    const n = norm(m.name), p = physKey(m.phys);
    const hit = [...childAttrs.values()].find((a) => norm(a.get('name')) === n || (p !== null && physKey(a.get('phys')) === p));
    const twin = [...made.values()].find((t) => t.entity === rel.to && (t.name === n || (p !== null && t.phys === p)));
    if (hit) add(i, 'clash', 'make', `${rel.to}에 이름 또는 물리명이 같은 속성(${String(hit.get('id'))})이 있습니다 — 다시 확인하세요`);
    else if (twin) add(i, 'clash', 'make', '이 계획의 다른 새 속성과 이름 또는 물리명이 겹칩니다');
    made.set(m.id, { entity: rel.to, name: n, phys: p });
  });
  return issues;
}

/** PK 묶음 끝 순번(PK는 위에 모여 있다 — 목업 placeAttr). */
function pkOrd(attrs: Y.Map<YMap>, except?: string): number {
  const live = (a: YMap) => isLive(a) && a.get('id') !== except;
  const last = lastOrd(attrs, (a) => live(a) && a.get('pk') === true);
  let next = Infinity;
  attrs.forEach((a) => { const o = a.get('ord'); if (live(a) && a.get('pk') !== true && typeof o === 'number' && o > last && o < next) next = o; });
  return next === Infinity ? last + 1 : (last + next) / 2;
}

/**
 * 계획을 문서와 맞춰 보고(checkFkPlan), 맞으면 관계 만들기 · FK 속성 만들기 · 기존 속성 사용을 **한 Y 트랜잭션**(update 한 번)으로 적용한다.
 * 맞지 않으면 아무것도 바꾸지 않고 이유를 돌려준다. 적용 중 오류가 나면 문서는 그대로다(transactAtomic).
 * 기존 속성 사용 = 이름 · 정의는 그대로, 타입(type · len · scale) · 도메인은 부모 키에 맞춘다(목업 fkApply).
 */
export function applyFkPlan(doc: Y.Doc, plan: FkPlan, origin?: unknown): ApplyResult {
  const issues = checkFkPlan(doc, plan);
  if (issues.length) return { ok: false, issues };
  const result = transactAtomic(doc, (d) => {
    const relations: string[] = [], used: string[] = [], madeIds: string[] = [];
    for (const r of plan.relations ?? []) { addRelation(d, { ...r, fk: [] }); relations.push(r.id); }
    for (const row of plan.rows) {
      const rel = relationsMap(d).get(row.relation)!;
      const from = String(rel.get('from')), to = String(rel.get('to'));
      const fk = rel.get('fk') as Y.Map<string>;
      const key = attrsOf(d, from)!.get(row.parent.attr)!;
      const attrs = attrsOf(d, to)!;
      const typed = { type: key.get('type') ?? null, len: key.get('len') ?? null, scale: key.get('scale') ?? null, dom: key.get('dom') ?? null };
      if (row.choice === 'use') {
        const id = row.use!.attr;
        const x = attrs.get(id)!;
        for (const [k, v] of Object.entries(typed)) x.set(k, v);
        if (row.nn !== undefined) x.set('nn', row.nn);
        if (row.pk && x.get('pk') !== true) { x.set('ord', pkOrd(attrs, id)); x.set('pk', true); x.set('nn', true); }
        fk.set(id, row.parent.attr);
        used.push(id);
      } else {
        const m = row.make!;
        const [id, x] = makeAttr({
          id: m.id, name: m.name.trim(), phys: m.phys,
          type: typed.type as string | null, len: typed.len as number | null, scale: typed.scale as number | null, dom: typed.dom as string | null,
          desc: String(key.get('desc') ?? ''), pk: !!row.pk, nn: !!row.pk || !!row.nn,
        }, row.pk ? pkOrd(attrs) : lastOrd(attrs) + 1);
        attrs.set(id, x);
        fk.set(id, row.parent.attr);
        madeIds.push(id);
      }
    }
    return { relations, used, made: madeIds };
  }, origin);
  return { ok: true, ...result };
}
