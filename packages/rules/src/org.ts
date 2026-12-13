import { ALL_SYSTEMS, type Actor, type ApprovalDoc, type OrgPolicy, type Role } from '@neodb/domain';
import { canUser, canUserAct, expired, inScope, type RulesCtx } from './access.js';
import { PERMS, type PermId } from './perms.js';
import type { RoleChangeValuesR } from './me.js';

/**
 * org 판정(T-P4-101) — 관리 변경 확인 요청(결재 정책 느슨해짐 · 높은 역할 부여 · 담당 넓히기 · 이름 · 부서 수정)과 사업 종료.
 * **권한 상승 통제의 한 곳**: 정책 · 역할을 저장하는 모든 경로(설정 › 기관 · 사용자 · 시스템 담당 · 사업 종료)는 policyLoosening · highRoleGate를 거치고,
 * 확인은 adminConfirmDeny · adminRequestNext · adminRequestStale로만 판정한다(p4-task-list §4-3 ‘두 사람 확인 우회’).
 * 기준: 목업 app.js 1467 ~ 1478줄 · settings.html 470 ~ 553 · 767 ~ 815줄 · approvals.html 219 ~ 245줄 · mypage.html 192 ~ 205줄.
 * 값 목록 · 모양 · 문구는 @neodb/domain org.ts. worktree에서는 @neodb/domain이 main 체크아웃 dist로 접합돼 새 기호를 import하면 typecheck가 깨지므로
 * (header-map HeaderSpec과 같은 이유) 값 목록을 여기에 한 번 더 적고 시험이 domain과 같은지 본다.
 */
export const ADMIN_REQUEST_KINDS_R = ['policy_loosen', 'role_grant', 'role_widen', 'profile', 'role_change'] as const;
export type AdminRequestKindR = (typeof ADMIN_REQUEST_KINDS_R)[number];
export const ADMIN_REQUEST_STATUSES_R = ['wait', 'ok', 'no', 'withdrawn', 'expired', 'stale'] as const;
export type AdminRequestStatusR = (typeof ADMIN_REQUEST_STATUSES_R)[number];
export const ADMIN_REQUEST_ACTIONS_R = ['confirm', 'reject', 'withdraw', 'expire'] as const;
export type AdminRequestActionR = (typeof ADMIN_REQUEST_ACTIONS_R)[number];
export type AdminRequestDenyR = 'self_request' | 'self_target' | 'no_perm';

/** 높은 역할(29 R-03 · FB-7) — domain HIGH_ROLES와 같다. 부여 · 담당 넓히기는 기관 담당자 확인 */
export const HIGH_ROLES_R: readonly Role[] = ['biz', 'da', 'owner', 'admin', 'auditor'];
export const isHighRole = (r: Role): boolean => HIGH_ROLES_R.includes(r);

// ---- 결재 정책 느슨해짐 (R-01) ----

/** 느슨해지는 칸(domain PolicyLoosenValues) — finalModel = 시스템 코드 → 모델 확정 최종 승인 */
export interface PolicyLoosenR { finalDict?: boolean; selfAppr?: boolean; finalModel?: Record<string, boolean> }
const fmOn = (p: Pick<OrgPolicy, 'finalModel'>, sys: string): boolean => p.finalModel[sys] !== false;
const selfOn = (p: Pick<OrgPolicy, 'selfAppr'>): boolean => p.selfAppr !== false;

/**
 * 결재 정책 저장 → 지금 적용할 값 + 기관 담당자 확인이 필요한 느슨해짐(목업 settings.html 479 ~ 486줄).
 * 느슨해짐 = 사전 신청 최종 승인 끔 · 시스템의 모델 확정 최종 승인 끔 · 자기 승인 허용. 그 칸은 applyNow에서 이전 값 그대로 두고 요청으로 간다.
 * 조이기(켬 · 비허용) · 다른 칸은 바로 적용. finalModel은 꺼짐만 저장한다(없는 키 = 켬).
 */
export function policyLoosening(before: OrgPolicy, after: OrgPolicy): { loosen: { before: PolicyLoosenR; after: PolicyLoosenR } | null; applyNow: OrgPolicy } {
  const lb: PolicyLoosenR = {};
  const la: PolicyLoosenR = {};
  if (before.finalDict && !after.finalDict) { lb.finalDict = true; la.finalDict = false; }
  const fmOff = Object.keys(after.finalModel).filter((s) => fmOn(before, s) && !fmOn(after, s));
  if (fmOff.length) { lb.finalModel = Object.fromEntries(fmOff.map((s) => [s, true])); la.finalModel = Object.fromEntries(fmOff.map((s) => [s, false])); }
  if (!selfOn(before) && selfOn(after)) { lb.selfAppr = false; la.selfAppr = true; }
  const finalModel: Record<string, boolean> = {};
  for (const [s, v] of Object.entries(after.finalModel)) if (v === false && !fmOff.includes(s)) finalModel[s] = false;
  const applyNow: OrgPolicy = { ...after, finalDict: la.finalDict === false ? before.finalDict : after.finalDict, finalModel };
  if (la.selfAppr) applyNow.selfAppr = before.selfAppr;
  if (applyNow.selfAppr === undefined) delete applyNow.selfAppr;
  return { loosen: Object.keys(la).length ? { before: lb, after: la } : null, applyNow };
}

/**
 * 결재 정책 저장(approvalsUpdatePolicy — 본문 = finalDict · selfAppr, finalModel 없음)의 느슨해짐 판정(TP4101-03).
 * 지금 정책에 본문 칸만 덮어쓴 값으로 policyLoosening을 부른다 — 시스템별 모델 확정 최종 승인(finalModel)은 그대로 보존된다.
 */
export function policyUpdateLoosening(cur: OrgPolicy, body: { finalDict: boolean; selfAppr: boolean }): ReturnType<typeof policyLoosening> {
  return policyLoosening(cur, { ...cur, finalModel: { ...cur.finalModel }, finalDict: body.finalDict, selfAppr: body.selfAppr });
}

/** 요청 제목의 ‘무엇’(목업 what) — sysName: 시스템 코드 → 이름(없으면 코드) */
export function policyLoosenWhat(l: { before: PolicyLoosenR; after: PolicyLoosenR }, sysName: Readonly<Record<string, string>>): string {
  const off = Object.keys(l.after.finalModel ?? {});
  return [
    l.after.finalDict === false ? '사전 신청 최종 승인 끔' : '',
    off.length ? `모델 확정 최종 승인 끔(${off.map((s) => sysName[s] ?? s).join(', ')})` : '',
    l.after.selfAppr ? '자기 승인 허용' : '',
  ].filter(Boolean).join(' · ');
}

/** 확인되면 적용(목업 applyAdminReq policy 갈래) — 꺼짐만 저장 */
export function applyPolicyLoosen(cur: OrgPolicy, after: PolicyLoosenR): OrgPolicy {
  const out: OrgPolicy = { ...cur, finalModel: { ...cur.finalModel } };
  if (after.finalDict !== undefined) out.finalDict = after.finalDict;
  for (const [s, v] of Object.entries(after.finalModel ?? {})) if (v === false) out.finalModel[s] = false;
  if (after.selfAppr !== undefined) out.selfAppr = after.selfAppr;
  return out;
}

// ---- 높은 역할 부여 · 담당 넓히기 (R-03 · D-017) ----

export interface GrantR { roles: readonly Role[]; systems: readonly string[]; areas?: readonly string[] }
export interface GrantFull { roles: Role[]; systems: string[]; areas: string[] }
/** 사용 중 기관 담당자로 세는 대상의 상태 · 사용 기한 */
export interface OwnerStandingR { status: 'active' | 'stopped' | 'locked'; until: string | null }
export type HighGateR =
  | { kind: 'ok' }
  /** 첫 기관 담당자 — 바로 적용 + 감사 ‘첫 기관 담당자 지정’(N-01) */
  | { kind: 'boot' }
  /**
   * 기관 담당자 확인 — roles = 새로 주는 높은 역할 · systems = 넓히는 담당 시스템 · areas = 넓히는 할당 업무 영역.
   * applyNow = 지금 저장할 값(확인 대기 부분을 뺀 것) = 요청의 before, after = 확인되면 적용할 전체 값.
   */
  | { kind: 'confirm'; reqKind: 'role_grant' | 'role_widen'; roles: Role[]; systems: string[]; areas: string[]; applyNow: GrantFull; after: GrantFull };

/** 사용 중 기관 담당자로 세는가 — 중지 아님 · 기한 없음 또는 오늘까지(잠김은 사용 중 — 목업 ownersActive) */
export const countsAsActiveOwner = (s: OwnerStandingR, today: string): boolean => s.status !== 'stopped' && (s.until === null || s.until >= today);

/**
 * 목업 gateHigh(settings.html 521 ~ 531줄). prev = 지금 값(등록이면 null), next = 저장하려는 값.
 * o.activeOwners = 잠근 뒤 센 사용 중 기관 담당자 수, o.targetAfter = 변경 뒤 대상의 상태 · 기한.
 * 넓히기 = 가진 높은 역할을 유지하며 담당 시스템을 더함(지금 ‘전체’면 없음) · 업무 담당자의 할당 영역을 더함(F7-01). 빼기 · 줄이기는 언제나 바로.
 * 첫 기관 담당자 예외(D-017 임시 409를 대체)는 기관 담당자 0명 · 더하는 높은 역할이 기관 담당자 하나뿐 · 넓히기 없음 · 변경 뒤 사용 중일 때만.
 */
/** 넓히기 확인 대기 중 지금 적용할 담당 — 새 시스템을 뺀 나머지, ‘전체’를 더하는 것이면 지금 담당도 유지(F-1366) */
function nowSystems(prev: readonly string[], next: readonly string[], add: readonly string[]): string[] {
  const keep = next.filter((c) => !add.includes(c));
  return add.includes(ALL_SYSTEMS) ? [...keep, ...prev.filter((c) => !keep.includes(c))] : keep;
}

export function highRoleGate(prev: GrantR | null, next: GrantR, o: { activeOwners: number; targetAfter: OwnerStandingR; today: string }): HighGateR {
  const prevRoles = prev?.roles ?? [];
  const add = next.roles.filter((r) => isHighRole(r) && !prevRoles.includes(r));
  const sysAdd = prev && !prev.systems.includes(ALL_SYSTEMS) ? next.systems.filter((c) => !prev.systems.includes(c)) : [];
  const prevAreas = prev?.areas ?? [];
  const nextAreas = next.roles.includes('biz') ? [...(next.areas ?? [])] : [];
  const areaAdd = nextAreas.filter((a) => !prevAreas.includes(a));
  const sysWiden = !!prev && next.roles.some((r) => isHighRole(r) && prevRoles.includes(r)) && sysAdd.length > 0;
  const areaWiden = !!prev && prevRoles.includes('biz') && areaAdd.length > 0;
  if (!add.length && !sysWiden && !areaWiden) return { kind: 'ok' };
  if (o.activeOwners === 0 && add.length === 1 && add[0] === 'owner' && !sysWiden && !areaWiden && countsAsActiveOwner(o.targetAfter, o.today)) return { kind: 'boot' };
  const nowRoles = next.roles.filter((r) => !add.includes(r));
  return {
    kind: 'confirm',
    reqKind: add.length ? 'role_grant' : 'role_widen',
    roles: add,
    systems: sysWiden ? sysAdd : [],
    areas: areaAdd,
    // F-1366: ‘전체’로 넓히면 sysAdd = ['전체']라 새 목록에서 빼면 빈 목록이 된다 — 지금 담당(prev)을 그대로 둔다(확인되면 after로 ‘전체’)
    applyNow: { roles: nowRoles, systems: sysWiden ? nowSystems(prev!.systems, next.systems, sysAdd) : [...next.systems], areas: nowRoles.includes('biz') ? nextAreas.filter((a) => prevAreas.includes(a)) : [] },
    after: { roles: [...next.roles], systems: [...next.systems], areas: nextAreas },
  };
}

/**
 * 받는 사람의 확인 대기 역할(계정 패널 · 확인 대기 표시용). **결재 판정은 이 값을 쓰지 않는다** — 확인 전 역할은 iam.user_roles에 없으므로
 * canUser · canUserAct · approversFor는 지금 역할만 본다(BH-approvals-152 ‘확인 대기 역할은 결재 판정 밖’).
 */
export function pendingGrantOf(reqs: ReadonlyArray<{ kind: AdminRequestKindR; status: AdminRequestStatusR; target: string | null; after: unknown }>, userId: string, nowRoles: readonly Role[]): Role[] {
  const out: Role[] = [];
  for (const r of reqs) {
    if (r.status !== 'wait' || r.target !== userId || (r.kind !== 'role_grant' && r.kind !== 'role_widen')) continue;
    for (const x of (r.after as GrantFull).roles) if (!nowRoles.includes(x) && !out.includes(x)) out.push(x);
  }
  return out;
}

// ---- 확인할 수 있는 사람 · 상태 전이 ----

export interface AdminRequestWho { kind: AdminRequestKindR; status: AdminRequestStatusR; requester: string; target: string | null }

/** 확인 권한 — 정책 · 역할 = 기관 담당자(admin.confirm), 이름 · 부서 수정 · 역할 변경 요청(T-P4-201) = Admin(users — 목업 mypage ‘관리자(Admin)가 승인’ · ‘관리자에게 요청’) */
export const adminConfirmPerm = (k: AdminRequestKindR): PermId => (k === 'profile' || k === 'role_change' ? 'users' : 'admin.confirm');

/** 이 사람이 확인 · 거절할 수 없는 이유(없으면 null) — 신청자 → 받는 사람 → 권한 순(목업 approvals.html 문구 순서) */
export function adminConfirmDeny(ctx: RulesCtx, u: Actor | undefined, r: Pick<AdminRequestWho, 'kind' | 'requester' | 'target'>): AdminRequestDenyR | null {
  if (u && r.requester === u.id) return 'self_request';
  if (u && r.target === u.id) return 'self_target';
  return canUser(ctx, u, adminConfirmPerm(r.kind)) ? null : 'no_perm';
}
/** 목업 canConfirmAR — 대기 중 · 확인 권한 · 신청자 아님 · 받는 사람 아님(임시 비밀번호 · 중지 · 기한 만료는 canUser가 막는다) */
export const canConfirmAdminRequest = (ctx: RulesCtx, u: Actor | undefined, r: AdminRequestWho): boolean => r.status === 'wait' && adminConfirmDeny(ctx, u, r) === null;
/** 확인할 수 있는 사람(목업 confirmersFor) — 비면 요청을 만들지 않는다(409 no_confirmer) · 알림 받는 사람 */
export const adminConfirmersOf = (ctx: RulesCtx, r: AdminRequestWho): Actor[] => ctx.users.filter((u) => canConfirmAdminRequest(ctx, u, { ...r, status: 'wait' }));

export type AdminRequestNextR =
  | { ok: true; to: Exclude<AdminRequestStatusR, 'wait'> }
  /** already_decided(409 — to: 'expired'면 기한이 지나 자동 취소로 저장한 뒤) · not_due(기한 전 자동 취소 — worker만) · not_requester(403) · 확인 불가 이유(403) */
  /** stale(TP4101-01 · D-130 ④) = 시작 값이 바뀜 — 서버는 status stale + 감사 기록을 저장한 뒤 409 CONFLICT_STATE(detail { reason: stale, status: stale }) */
  | { ok: false; error: 'already_decided' | 'not_due' | 'not_requester' | AdminRequestDenyR; to?: 'expired' }
  | { ok: false; error: 'stale'; to: 'stale' }
  /** not_applied(TP4201-05 · D-144 ④) = role_change를 Admin이 아직 반영하지 않고 확인 — 저장하지 않고(대기 그대로) 409 CONFLICT_STATE(detail { reason: not_applied, status: wait }) */
  | { ok: false; error: 'not_applied' };

/**
 * 상태 머신 — wait에서만 움직인다(아래 표). now · until = ISO 시각. 서버는 대상 행을 잠근 뒤 이 함수로 판정한다.
 * | 지금 | 동작 | 조건 | 다음 |
 * | wait | confirm | 확인 가능(deny null) · 시작 값 그대로 | ok(적용) |
 * | wait | confirm | 확인 가능 · 시작 값 바뀜(adminRequestStale) | stale로 저장(적용 안 함) + 409 CONFLICT_STATE stale |
 * | wait | confirm | 확인 가능 · role_change를 아직 반영 안 함(roleChangeConfirmCheck not_applied) | 그대로 wait + 409 CONFLICT_STATE not_applied |
 * | wait | reject | 확인 가능(사유 필수 — 서버 입력 검사) | no |
 * | wait | withdraw | 신청자 | withdrawn |
 * | wait | expire | now ≥ until(worker) | expired |
 * | wait | 그 밖 | now ≥ until | expired로 저장 + 409 already_decided |
 * | 끝난 상태 | 무엇이든 | — | 409 already_decided(이미 처리됨) |
 */
export function adminRequestNext(r: { status: AdminRequestStatusR; until: string }, a: AdminRequestActionR, o: { now: string; deny: AdminRequestDenyR | null; isRequester: boolean; stale?: boolean; notApplied?: boolean }): AdminRequestNextR {
  if (r.status !== 'wait') return { ok: false, error: 'already_decided' };
  const due = Date.parse(o.now) >= Date.parse(r.until);
  if (a === 'expire') return due ? { ok: true, to: 'expired' } : { ok: false, error: 'not_due' };
  if (due) return { ok: false, error: 'already_decided', to: 'expired' };
  if (a === 'withdraw') return o.isRequester ? { ok: true, to: 'withdrawn' } : { ok: false, error: 'not_requester' };
  if (o.deny) return { ok: false, error: o.deny };
  if (a === 'reject') return { ok: true, to: 'no' };
  if (o.stale) return { ok: false, error: 'stale', to: 'stale' };
  return o.notApplied ? { ok: false, error: 'not_applied' } : { ok: true, to: 'ok' };
}

/**
 * 내 이름 · 부서 수정 요청 취소(orgWithdrawMyProfileRequest — F11-05 · TP4101-02): 화면이 본 요청 id(쿼리 requestId)와 rev(If-Match)를 함께 본다.
 * cur = 지금 대기 중인 내 요청(없으면 null). not_found → 404, request_changed(다른 요청 — 끝난 요청 A의 화면에서 새 요청 B) → 409 CONFLICT_STATE detail { reason: request_changed },
 * stale_revision → 409 CONFLICT_STALE_REVISION. 요청 id가 rev보다 먼저다(새 요청도 rev 1에서 시작하므로).
 */
export function profileWithdrawCheck(cur: { id: string; rev: number } | null, seen: { id: string; rev: number }): 'ok' | 'not_found' | 'request_changed' | 'stale_revision' {
  if (!cur) return 'not_found';
  if (cur.id !== seen.id) return 'request_changed';
  return cur.rev === seen.rev ? 'ok' : 'stale_revision';
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && [...a].sort().join('\u0000') === [...b].sort().join('\u0000');

/**
 * 시작 값이 바뀌었는가(목업 arStale — 확인 직전 다시 본다). true면 적용하지 않고 stale.
 * - policy_loosen: 요청의 before 칸만 — 지금 값이 before와 다름(finalModel은 시스템마다 켬 · 끔, selfAppr 없음 = 허용)
 * - role_grant · role_widen: 대상 없음 · 중지 · 기한 지남 · 역할 · 담당 시스템 · 할당 영역 집합이 before와 다름
 * - role_change(T-P4-201): **roleChangeConfirmCheck(before, after, cur) === 'stale'** — 요청한 변경이 반영된 것은 stale이 아니다(TP4201-05 · D-144 ④).
 *   after를 주지 않으면 role_grant와 같은 비교(옛 동작).
 * - profile: 대상 없음 · 이름 · 부서가 before와 다름
 */
export function adminRequestStale(kind: AdminRequestKindR, before: unknown, cur: unknown, today = '', after?: unknown): boolean {
  if (kind === 'role_change' && after !== undefined) return roleChangeConfirmCheck(before as GrantFull, after as RoleChangeValuesR, cur as (GrantFull & OwnerStandingR) | null, today) === 'stale';
  if (kind === 'policy_loosen') {
    const b = before as PolicyLoosenR;
    const c = cur as OrgPolicy;
    if (b.finalDict !== undefined && c.finalDict !== b.finalDict) return true;
    if (b.selfAppr !== undefined && selfOn(c) !== (b.selfAppr !== false)) return true;
    return Object.entries(b.finalModel ?? {}).some(([s, v]) => fmOn(c, s) !== (v !== false));
  }
  if (cur === null || cur === undefined) return true;
  if (kind === 'profile') {
    const b = before as { name: string; org: string };
    const c = cur as { name: string; org: string };
    return c.name !== b.name || c.org !== b.org;
  }
  const b = before as GrantFull;
  const c = cur as GrantFull & OwnerStandingR;
  return c.status === 'stopped' || (!!c.until && c.until < today) || !sameSet(c.roles, b.roles) || !sameSet(c.systems, b.systems) || !sameSet(c.areas ?? [], b.areas ?? []);
}

/**
 * 역할 · 시스템 변경 요청(role_change) 확인 판정(TP4201-05 · D-144 ④) — Admin은 설정 › 사용자에서 실제 역할 · 담당을 바꾼 뒤 이 요청을 확인한다.
 * before = 요청 때 역할 · 담당 · 할당 영역, want = 요청 값(after), cur = 지금 대상(없으면 null).
 * - stale: 대상 없음 · 중지 · 기한 지남, 또는 요청한 변경이 반영되지 않았는데 시작 값과 달라짐(다른 변경이 먼저) → stale로 저장 + 409 stale
 * - ok: 요청한 변경이 반영됨(role = 그 역할이 있음 · system = 그 시스템이 담당 범위 안(전체 포함) · off = 요청 때 역할 중 하나 이상이 빠짐) — 함께 바뀐 다른 값은 따지지 않는다
 * - not_applied: 아직 반영하지 않음(시작 값 그대로) → 저장하지 않고 409 CONFLICT_STATE not_applied(대기 그대로 — 반영한 뒤 다시 확인 · 또는 거절)
 */
export function roleChangeConfirmCheck(before: GrantFull, want: RoleChangeValuesR, cur: (GrantFull & OwnerStandingR) | null | undefined, today: string): 'ok' | 'not_applied' | 'stale' {
  if (!cur || cur.status === 'stopped' || (!!cur.until && cur.until < today)) return 'stale';
  const applied =
    want.want === 'role' ? cur.roles.includes(want.role as Role) : want.want === 'system' ? inScope(cur, want.system) : before.roles.some((r) => !cur.roles.includes(r));
  if (applied) return 'ok';
  const same = sameSet(cur.roles, before.roles) && sameSet(cur.systems, before.systems) && sameSet(cur.areas ?? [], before.areas ?? []);
  return same ? 'not_applied' : 'stale';
}

// ---- 역할 · 담당 변경 영향 보기 (R-16 — 목업 previewHtml) ----

const LIVE = ['da', 'biz', 'final'] as const;
export interface RoleImpactR {
  /** 늘어나는 · 줄어드는 일(모두가 가진 ‘*’ 권한은 세지 않는다) */
  plus: PermId[];
  minus: PermId[];
  /** 담당 시스템이 바뀌면 이전 · 이후 */
  systems: { before: string[]; after: string[] } | null;
  /** 처리하던 결재에서 빠지는 문서 · 그중 다른 처리자가 없는 문서 */
  lostDocs: string[];
  orphanDocs: string[];
  /** 위험한 겸임 문구(riskyCombo) */
  risky: string | null;
}

/** 위험한 겸임(목업 riskyCombo) — 사유 칸이 필수가 된다 */
export function riskyCombo(roles: readonly Role[]): string | null {
  const h = (r: Role) => roles.includes(r);
  if (h('admin') && h('da')) return 'Admin + DA — 설정을 바꾸는 사람이 결재도 합니다';
  if (h('admin') && h('owner')) return 'Admin + 기관 담당자 — 설정을 바꾸는 사람이 최종 승인도 합니다';
  if (h('da') && h('owner')) return 'DA + 기관 담당자 — 한 문서의 두 단계를 같은 사람이 맡을 수 없어 결재선이 좁아집니다';
  return null;
}

/**
 * 저장하면 바뀌는 것(확인 대기 부분 포함 — 요청한 전체 값으로 본다). u = 지금 계정(등록이면 null), docs = 진행 중 문서(서버가 그 사람이 처리할 수 있던 문서를 읽어 넘김).
 * 가짜 계정은 사용 중 · 임시 비밀번호 아님 · 기한 없음으로 본다(목업 fake) — 역할 차이만 드러나게.
 */
export function roleChangeImpact(ctx: RulesCtx, u: Actor | null, next: GrantR, docs: readonly ApprovalDoc[]): RoleImpactR {
  const base: Actor = u ?? { id: '\u0000new', name: '', roles: [], systems: [], status: 'active' };
  const fake = (roles: readonly Role[], systems: readonly string[], areas?: readonly string[]): Actor => {
    const a: Actor = { ...base, roles: [...roles], systems: [...systems], status: 'active', pwTemp: false };
    delete a.until;
    if (areas) a.areas = [...areas];
    return a;
  };
  const perms = (a: Actor | null) => (a ? PERMS.filter((p) => !p.roles.includes('*') && canUser(ctx, a, p.id)).map((p) => p.id) : []);
  const before = u ? fake(u.roles, u.systems, u.areas) : null;
  const after = fake(next.roles, next.systems, next.areas ?? (u?.areas ?? []));
  const p0 = perms(before);
  const p1 = perms(after);
  const sysChanged = !!u && !sameSet(u.systems, next.systems);
  const lost = u ? docs.filter((d) => (LIVE as readonly string[]).includes(d.step) && canUserAct(ctx, u, d, d.step) && !canUserAct(ctx, after, d, d.step)) : [];
  return {
    plus: p1.filter((p) => !p0.includes(p)),
    minus: p0.filter((p) => !p1.includes(p)),
    systems: sysChanged ? { before: [...u.systems], after: [...next.systems] } : null,
    lostDocs: lost.map((d) => d.id),
    orphanDocs: lost.filter((d) => !ctx.users.some((x) => x.id !== u!.id && canUserAct(ctx, x, d, d.step))).map((d) => d.id),
    risky: riskyCombo(next.roles),
  };
}

// ---- 사업 종료 (N-03 · R-10 · S-12) ----

export interface ProjectR { id: string; systems: readonly string[]; endedAt: string | null }
export type ProjectUserR = Actor & { projectId: string | null };

/**
 * 인수자 조건(목업 openPjEnd heirs — CI-13): 사용 중(중지 · 기한 지남 아님) · 임시 비밀번호 아님 · 중지 대상 아님 · 내부 계정 ·
 * 모델러 · 사업 대상 시스템을 모두 담당(편집할 수 있음)
 */
export function isProjectHeir(u: Actor, p: Pick<ProjectR, 'systems'>, today: string, pick: readonly string[]): boolean {
  return u.status !== 'stopped' && !expired(u, today) && !u.pwTemp && !pick.includes(u.id) && (u.kind ?? 'in') === 'in' && u.roles.includes('modeler') && p.systems.every((c) => inScope(u, c));
}

export type ProjectClosePlanR =
  | { ok: true; stop: string[]; unlink: string[]; docs: string[]; areas: string[]; batches: string[] }
  | { ok: false; reason: 'pick_required' | 'heir_required' | 'heir_invalid' | 'heir_in_line' | 'last_admin' | 'project_ended'; docs?: string[] };

/**
 * 사업 종료 계획(목업 pje-go) — 서버는 한 트랜잭션에서 잠근 뒤 이것으로 판정하고 그대로 실행한다(인계 → 일괄 중지 → sess_rev).
 * - stop: 고른 계정(이 사업 · 사용 중 · 외주/감리 · 나 아님)만. 그 밖을 고르면 pick_required
 * - unlink: 이 사업의 사용 중 내부 계정과 나 — 중지하지 않고 사업 연결만 푼다(N-06)
 * - docs · areas · batches: 고른 계정의 진행 중 신청 · 담당 업무 영역 · 끝나지 않은 엑셀 묶음 → 인수자에게(이력에 인계 · 원래 신청자 보존)
 * - docs[].heirInLine: 인수자가 그 문서의 결재선에서 처리할 수 있는가(서버가 canUserAct · daIds로 계산 — CI-14)
 */
export function projectClosePlan(i: {
  project: ProjectR; me: string; users: readonly ProjectUserR[]; pick: readonly string[]; heir: string | null; today: string;
  docs: ReadonlyArray<{ id: string; req: string; heirInLine: boolean }>; areas: ReadonlyArray<{ id: string; owner: string }>; batches: ReadonlyArray<{ id: string; by: string }>;
}): ProjectClosePlanR {
  if (i.project.endedAt) return { ok: false, reason: 'project_ended' };
  const mine = i.users.filter((u) => u.projectId === i.project.id && u.status !== 'stopped');
  const stoppable = mine.filter((u) => (u.kind === 'out' || u.kind === 'aud') && u.id !== i.me).map((u) => u.id);
  if (!i.pick.length || i.pick.some((id) => !stoppable.includes(id))) return { ok: false, reason: 'pick_required' };
  const stop = stoppable.filter((id) => i.pick.includes(id));
  const docs = i.docs.filter((d) => stop.includes(d.req));
  const areas = i.areas.filter((a) => stop.includes(a.owner)).map((a) => a.id);
  const batches = i.batches.filter((b) => stop.includes(b.by)).map((b) => b.id);
  const heir = i.heir === null ? null : i.users.find((u) => u.id === i.heir);
  if ((docs.length || areas.length || batches.length) && i.heir === null) return { ok: false, reason: 'heir_required' };
  if (i.heir !== null && (!heir || !isProjectHeir(heir, i.project, i.today, stop))) return { ok: false, reason: 'heir_invalid' };
  const admins = i.users.filter((u) => u.status !== 'stopped' && u.roles.includes('admin'));
  if (admins.length && admins.every((u) => stop.includes(u.id))) return { ok: false, reason: 'last_admin' };
  const clash = docs.filter((d) => d.heirInLine).map((d) => d.id);
  if (clash.length) return { ok: false, reason: 'heir_in_line', docs: clash };
  return { ok: true, stop, unlink: mine.filter((u) => !stoppable.includes(u.id)).map((u) => u.id), docs: docs.map((d) => d.id), areas, batches };
}
