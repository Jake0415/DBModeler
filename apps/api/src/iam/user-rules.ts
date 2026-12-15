import { randomInt } from 'node:crypto';
import { ACCT_KIND, ALL_SYSTEMS, ROLE_NAME, type Actor, type Role } from '@neodb/domain';
import { canUser, highRoleGate, type GrantR, type HighGateR, type OwnerStandingR } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { FIELD_LABEL, defaultViewScope, type UserState } from './user-input.js';

/**
 * 설정 › 사용자(SC-42) 판정 규칙 — 순수 함수. 서비스는 확정 트랜잭션 안에서 잠근 뒤 읽은 값으로 이것들을 부른다.
 */

/** 이 작업이 쓰는 감사 act — apps/api/src/audit/kinds.ts ACT_KIND에 모두 있다(종류 = 목업 audit.html 62줄 F2) */
export const USER_ACTS = [
  '사용자 등록', '첫 기관 담당자 지정', '역할 변경', '담당 시스템 변경', '소속 · 기한 · 조회 범위 변경', '사용자 정보 수정',
  '비밀번호 초기화', '계정 잠금 해제', '계정 사용 중지', '계정 다시 사용',
  // T-P5-002 — 계정 삭제(domain USER_DELETE_AUDIT_ACT) · 인증 방식 변경(domain USER_AUTH_AUDIT_ACT)
  '사용자 삭제', '인증 방식 변경',
] as const;
export type UserAct = (typeof USER_ACTS)[number];

/**
 * 409 CONFLICT_STATE의 detail.reason 값 — domain 코드 · 문구는 계약 후속(F-171)이 정한다.
 * no_confirmer = 높은 역할 부여 · 넓히기를 확인할 기관 담당자(나 · 받는 사람 아님)가 없음 — 아무것도 저장하지 않음(T-P4-102 · org 조각) /
 * pending_exists = 그 사람의 역할 확인 요청이 이미 대기 / last_admin = 사용 중 Admin이 0명이 된다 /
 * not_locked = 잠기지 않은 계정 잠금 해제 / sso_account = SSO 계정 비밀번호 초기화 / already_stopped · not_stopped = 상태 전이 불가
 */
export const CONFLICT_REASONS = ['no_confirmer', 'pending_exists', 'last_admin', 'not_locked', 'sso_account', 'already_stopped', 'not_stopped'] as const;
export type ConflictReason = (typeof CONFLICT_REASONS)[number];

/**
 * 높은 역할(HIGH_ROLES — 29 R-03) 부여 · 그 역할의 담당 시스템 · 할당 업무 영역 넓히기 판정은 @neodb/rules highRoleGate 한 곳(T-P4-101 — 권한 상승 통제).
 * D-017 임시 동작(409 needs_owner_confirm)은 T-P4-102에서 기관 담당자 확인 요청으로 바뀌었다 — gate confirm이면 applyNow만 저장하고
 * 나머지는 org.admin_requests(role_grant · role_widen)로 간다(users.service.ts). 첫 기관 담당자(0명일 때 1명)만 바로(gate boot — N-01 · TP105-04).
 */
export { highRoleGate, countsAsActiveOwner } from '@neodb/rules';
export type { HighGateR as HighGate, OwnerStandingR as OwnerStanding } from '@neodb/rules';

/**
 * 높은 역할 판정의 한 입구(D-137 · TP4104-02) — 영향 조회(org role-impact) · 등록 · 수정이 모두 이것으로 판단한다.
 * 대상의 ‘변경 후’ 상태 · 기한으로 첫 기관 담당자(boot)를 가린다: untilChange = 이번에 저장할 기한(undefined = 바꾸지 않음 → until).
 */
export function gateAfterChange(
  prev: GrantR | null,
  next: GrantR,
  o: { activeOwners: number; today: string; status: OwnerStandingR['status']; until: string | null; untilChange?: string | null },
): HighGateR {
  return highRoleGate(prev, next, { activeOwners: o.activeOwners, targetAfter: { status: o.status, until: o.untilChange !== undefined ? o.untilChange : o.until }, today: o.today });
}

/** 잠근 뒤 DB에서 다시 읽은 실행자 — sess_rev · lock_until은 판정에만 쓰고 어디에도 내보내지 않는다 */
export type FreshActor = Actor & { sessRev: number; lockUntil: Date | null };

/**
 * 잠근 뒤 실행자 재검사(TP105-01 · 설계 §13.6) — 사용자 관리 쓰기는 advisory 잠금을 얻은 직후, 대상을 읽거나 판정하기 전에 이것을 거친다.
 * ① users 권한(역할 · 중지 · 사용 기한 — canUser) ② 상태 사용 중(잠금 시각 전의 잠김이 아님 — 로그인 auth.controller.ts와 같은 기준)
 * ③ 요청 세션의 rev = 지금 sess_rev ④ 임시 비밀번호(변경 전용) 상태가 아님.
 * 행이 없거나 ③이면 'revoked'(401 — 회수된 세션), ① · ② · ④이면 'stale'(403 FORBIDDEN_STALE_PERMISSION), 모두 맞으면 null.
 * 역할을 빼면 같은 트랜잭션에서 세션도 회수되므로 ①을 먼저 본다 — 화면은 ‘권한이 바뀌었습니다’를 보여 준다.
 */
export function actorRecheck(f: FreshActor | undefined, sessionRev: number | null, now: number): 'revoked' | 'stale' | null {
  if (!f) return 'revoked';
  if (!canUser(baseCtx(), f, 'users')) return 'stale';
  if (f.status === 'locked' && f.lockUntil && f.lockUntil.getTime() > now) return 'stale';
  if (sessionRev === null || f.sessRev !== sessionRev) return 'revoked';
  if (f.pwTemp) return 'stale';
  return null;
}

/**
 * 마지막 Admin(15:75 · 14:46 · 49 · 104) — 사용 중(중지 아님)인 Admin이 0명이 되는가.
 * activeAdminIds = 잠근 뒤 센 사용 중 Admin 전부, targetActiveAdminAfter = 변경 뒤 대상이 여전히 사용 중 Admin인가.
 */
export function leavesNoAdmin(o: { activeAdminIds: readonly string[]; targetId: string; targetActiveAdminAfter: boolean }): boolean {
  if (!o.activeAdminIds.includes(o.targetId) || o.targetActiveAdminAfter) return false;
  return o.activeAdminIds.every((id) => id === o.targetId);
}

const roleText = (roles: readonly Role[]) => roles.map((r) => ROLE_NAME[r]).join('·') || '조회만';
const sysText = (systems: readonly string[]) => systems.join(', ') || '—';
const viewOf = (s: UserState) => s.viewScope ?? defaultViewScope(s.kind);
/** 목업 709줄 소속 문구 — 소속 · 기한 · 조회 범위(예외 사유) */
const acctText = (s: UserState) =>
  `${ACCT_KIND[s.kind]}${s.until ? ` · 기한 ${s.until}` : ''} · 조회 ${viewOf(s) === 'org' ? '기관 전체' : '담당 시스템'}${s.viewScope && s.viewWhy ? `(예외: ${s.viewWhy})` : ''}`;
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const INFO_KEYS = ['company', 'org', 'name', 'phone', 'mail'] as const;

export interface UserChange {
  changed: boolean;
  /** 감사 act — 목업 709줄 순서: 역할 변경 › 담당 시스템 변경 › 소속 · 기한 · 조회 범위 변경 › 사용자 정보 수정 */
  act: UserAct;
  /** 감사 사유 — 전 → 후. 연락처 · 이름 같은 개인정보 값은 칸 이름만 */
  why: string;
  /** 역할을 뺐다 — 그 사람의 열린 세션을 끝낸다(목업 707줄) */
  rolesRemoved: boolean;
  /** 담당 시스템을 줄였다 — 세션을 끝낸다(목업 702줄) */
  systemsReduced: boolean;
  /** 할당 업무 영역을 줄였다(비우기 포함) — 세션을 끝낸다(목업 702줄 · F7-03) */
  areasReduced: boolean;
}

/** areaName = 영역 id → 이름(감사 문구 — 없으면 id 그대로) */
export function describeUserChange(prev: UserState, next: UserState, areaName: (id: string) => string = (id) => id): UserChange {
  const roleChg = !same(prev.roles, next.roles);
  const sysChg = !same(prev.systems, next.systems);
  const areaChg = !same(prev.areas, next.areas);
  const areaText = (xs: readonly string[]) => xs.map(areaName).join(', ') || '—';
  const acctChg = acctText(prev) !== acctText(next) || prev.viewWhy !== next.viewWhy;
  const infoChg = INFO_KEYS.filter((k) => prev[k] !== next[k]);
  const why = [
    roleChg ? `역할 ${roleText(prev.roles)} → ${roleText(next.roles)}` : '',
    sysChg ? `담당 ${sysText(prev.systems)} → ${sysText(next.systems)}` : '',
    areaChg ? `할당 업무 영역 ${areaText(prev.areas)} → ${areaText(next.areas)}` : '', // 목업 709줄 · F7-05
    acctChg ? `${acctText(prev)} → ${acctText(next)}` : '',
    infoChg.length ? `${infoChg.map((k) => FIELD_LABEL[k]).join(' · ')} 수정` : '',
  ].filter(Boolean).join(' · ');
  const act: UserAct = roleChg ? '역할 변경' : sysChg ? '담당 시스템 변경' : acctChg ? '소속 · 기한 · 조회 범위 변경' : '사용자 정보 수정';
  return {
    changed: roleChg || sysChg || areaChg || acctChg || infoChg.length > 0,
    act,
    why,
    rolesRemoved: prev.roles.some((r) => !next.roles.includes(r)),
    systemsReduced: !next.systems.includes(ALL_SYSTEMS) && prev.systems.some((s) => !next.systems.includes(s)),
    areasReduced: prev.areas.some((a) => !next.areas.includes(a)),
  };
}

/** 자기 보호 칸(15:75 · 14:46) — 역할 · 담당 시스템 · 소속 · 기한 · 조회 범위가 바뀌는가(연락처 · 이름 · 회사 · 부서는 허용) */
export function selfProtectedChange(prev: UserState, next: UserState): boolean {
  return !same(prev.roles, next.roles) || !same(prev.systems, next.systems) || !same(prev.areas, next.areas) || prev.kind !== next.kind || prev.until !== next.until
    || prev.viewScope !== next.viewScope || prev.viewWhy !== next.viewWhy;
}

/** 임시 비밀번호 글자 — 목업 app.js 64줄 tempPassword(헷갈리는 글자 I · l · O · o · 0 · 1 제외) */
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ', LOWER = 'abcdefghijkmnpqrstuvwxyz', DIGIT = '23456789', SPECIAL = '!@#$%*?';
const ALL_CHARS = UPPER + LOWER + DIGIT + SPECIAL;
export const TEMP_PASSWORD_LENGTH = 12;

/**
 * 12자 임시 비밀번호(14:34) — node:crypto 난수(randomInt), 대문자 · 소문자 · 숫자 · 특수문자 하나씩 + 섞기.
 * 비밀번호 규칙(passwordProblems)은 적용하지 않는다 — 목업 tempPassword(app.js 64줄)도 규칙으로 다시 만들지 않는다(F-175 지시서).
 * 사용자가 첫 로그인에서 바꾸는 새 비밀번호에 규칙이 적용된다. rnd는 시험에서 난수 원천을 바꿀 때만.
 */
export function tempPassword(rnd: (n: number) => number = randomInt): string {
  const pick = (s: string) => s[rnd(s.length)]!;
  const c = [pick(UPPER), pick(LOWER), pick(DIGIT), pick(SPECIAL)];
  while (c.length < TEMP_PASSWORD_LENGTH) c.push(pick(ALL_CHARS));
  for (let i = c.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [c[i], c[j]] = [c[j]!, c[i]!];
  }
  return c.join('');
}
