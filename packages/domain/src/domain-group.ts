/**
 * 도메인 그룹 · 분류 계약(T-P3-301 · SC-17) — 형 · 파서. 순수. 기준: 목업 domain-groups.html.
 * 그룹 = DA가 결재 없이 바로 고침(dict.group · 사유 필수 · 변경 기록), 분류 = 사전 신청 결재(dict.request — 결재 항목 종류 class).
 * 조각 = contract/fragments/domain-groups.openapi.json, 판정 = @neodb/rules domain-groups, 표 = dict.domain_groups · domain_classes · domain_group_log(0030).
 */
import type { DictKind } from './dict.js';

/** 글자 수 — 그룹명 40 · 설명 500 · 사유 1,000 · 분류명 20(목업 maxlength), 상세에 싣는 도메인 · 용어 · 기록 수 */
export const DOMAIN_GROUP_LIMITS = Object.freeze({ name: 40, description: 500, why: 1000, className: 20, domains: 200, terms: 20, log: 100 });

/** 결재 문서의 항목 종류 — 사전 항목 + 도메인 분류(appr.doc_items.kind, 0030) */
export type ApprItemKind = DictKind | 'class';

export const DOMAIN_GROUP_STATUSES = ['active', 'retired'] as const;
export type DomainGroupStatus = (typeof DOMAIN_GROUP_STATUSES)[number];
/** 화면 이름 — 목업 stLabel */
export const DOMAIN_GROUP_STATUS_NAME: Readonly<Record<DomainGroupStatus, string>> = { active: '유효', retired: '사용 중지' };

type Check<T> = { ok: true; value: T } | { ok: false; field: string };
function texts<K extends string>(v: unknown, limits: Readonly<Record<K, number>>, also: readonly string[] = []): Check<Record<K, string>> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, field: 'body' };
  const o = v as Record<string, unknown>;
  const keys = Object.keys(limits) as K[];
  const x = Object.keys(o).find((k) => !keys.includes(k as K) && !also.includes(k));
  if (x) return { ok: false, field: x };
  const out = {} as Record<K, string>;
  for (const k of keys) {
    const t = o[k];
    if (typeof t !== 'string' || !t.trim() || t.trim().length > limits[k]) return { ok: false, field: k };
    out[k] = t.trim();
  }
  return { ok: true, value: out };
}

export interface DomainGroupBody { name: string; description: string; why: string }
/** POST /domain-groups · PATCH /domain-groups/{id} 본문 — 셋 다 필수(BH-domain-groups-024) */
export function checkDomainGroupBody(v: unknown): Check<DomainGroupBody> {
  const { name, description, why } = DOMAIN_GROUP_LIMITS;
  const r = texts(v, { name, description, why });
  return r.ok && /[<>]/.test(r.value.name) ? { ok: false, field: 'name' } : r;
}

/** POST /domain-groups/{id}/status 본문 */
export function checkDomainGroupStatusBody(v: unknown): Check<{ status: DomainGroupStatus; why: string }> {
  const r = texts(v, { why: DOMAIN_GROUP_LIMITS.why }, ['status']);
  if (!r.ok) return r;
  const status = DOMAIN_GROUP_STATUSES.find((s) => s === (v as { status?: unknown }).status);
  return status ? { ok: true, value: { status, why: r.value.why } } : { ok: false, field: 'status' };
}

/** 분류 신청 항목에 담는 값 — 추가는 네 칸 모두, 변경은 바뀐 칸만 */
export interface ClassFields { name: string; fw: string; groupId: string; description: string }
/** 분류 신청 항목(사전 신청의 항목 종류 class) — 사용 중지만 사유(why)를 싣는다(BH-domain-groups-054). 저장 = appr.doc_items.why */
export type ApprovalClassItem =
  | { kind: 'class'; op: 'add'; name: string; after: ClassFields }
  | { kind: 'class'; op: 'change'; id: string; ver: number; name: string; after: Partial<ClassFields> }
  | { kind: 'class'; op: 'retire'; id: string; ver: number; name: string; why: string };

const CLASS_ITEM_KEYS = { add: ['kind', 'op', 'name', 'after'], change: ['kind', 'op', 'id', 'ver', 'name', 'after'], retire: ['kind', 'op', 'id', 'ver', 'name', 'why'] } as const;
const CLASS_FIELDS = ['name', 'fw', 'groupId', 'description'] as const;
/** 분류 신청 항목의 모양 — 업무 판정(이름 겹침 · 도메인이 씀 …)은 @neodb/rules classProblems */
export function checkApprovalClassItem(v: unknown): Check<ApprovalClassItem> {
  const bad = (field: string): { ok: false; field: string } => ({ ok: false, field });
  if (!v || typeof v !== 'object' || Array.isArray(v)) return bad('body');
  const o = v as Record<string, unknown>, L = DOMAIN_GROUP_LIMITS;
  const text = (x: unknown, max: number) => typeof x === 'string' && x.trim().length > 0 && x.length <= max;
  if (o.kind !== 'class') return bad('kind');
  const op = (['add', 'change', 'retire'] as const).find((x) => x === o.op);
  if (!op) return bad('op');
  const keys: readonly string[] = CLASS_ITEM_KEYS[op];
  const x = Object.keys(o).find((k) => !keys.includes(k)) ?? keys.find((k) => !Object.hasOwn(o, k));
  if (x) return bad(x);
  if (!text(o.name, L.className)) return bad('name');
  if (op !== 'add') {
    if (!text(o.id, 64)) return bad('id');
    if (!Number.isInteger(o.ver) || (o.ver as number) < 1) return bad('ver');
  }
  if (op === 'retire') return text(o.why, L.why) ? { ok: true, value: o as unknown as ApprovalClassItem } : bad('why');
  const a = o.after as Record<string, unknown> | null;
  if (!a || typeof a !== 'object' || Array.isArray(a)) return bad('after');
  const has = Object.keys(a);
  if (op === 'add' ? CLASS_FIELDS.some((k) => !has.includes(k)) : !has.length) return bad('after');
  for (const k of has) {
    const max = k === 'name' ? L.className : k === 'fw' ? 200 : k === 'groupId' ? 64 : 0;
    const ok = k === 'description' ? typeof a[k] === 'string' && (a[k] as string).length <= L.description : max > 0 && text(a[k], max);
    if (!ok) return bad(`after.${k}`);
  }
  return { ok: true, value: o as unknown as ApprovalClassItem };
}

/** 변경 기록의 동작 · 감사 act(목업 record — 화면에는 ‘미사용’을 ‘사용 중지’로 보인다) */
export const DOMAIN_GROUP_ACTS = ['add', 'edit', 'retire', 'reuse'] as const;
export type DomainGroupAct = (typeof DOMAIN_GROUP_ACTS)[number];
export const DOMAIN_GROUP_ACT_NAME: Readonly<Record<DomainGroupAct, string>> = { add: '그룹 추가', edit: '그룹 수정', retire: '그룹 사용 중지', reuse: '그룹 다시 사용' };

/** 409 CONFLICT_STATE detail.reason — common 공통 그룹 · name_locked 묶인 분류 · 도메인이 있어 이름 잠김 · in_use 사용 중인 분류 · pending 신청 중 분류 · same 바뀐 것 없음 */
export const DOMAIN_GROUP_CONFLICTS = ['common', 'name_locked', 'in_use', 'pending', 'same'] as const;
