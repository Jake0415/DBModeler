import { randomInt } from 'node:crypto';
import { ACCT_KIND, ALL_SYSTEMS, HIGH_ROLES, ROLE_NAME, type Role } from '@neodb/domain';
import { pwProblems } from '../auth/auth.controller.js';
import { FIELD_LABEL, defaultViewScope, type UserState } from './user-input.js';

/**
 * 설정 › 사용자(SC-42) 판정 규칙 — 순수 함수. 서비스는 확정 트랜잭션 안에서 잠근 뒤 읽은 값으로 이것들을 부른다.
 */

/** 이 작업이 쓰는 감사 act — apps/api/src/audit/kinds.ts ACT_KIND에 모두 있다(종류 = 목업 audit.html 62줄 F2) */
export const USER_ACTS = [
  '사용자 등록', '첫 기관 담당자 지정', '역할 변경', '담당 시스템 변경', '소속 · 기한 · 조회 범위 변경', '사용자 정보 수정',
  '비밀번호 초기화', '계정 잠금 해제', '계정 사용 중지', '계정 다시 사용',
] as const;
export type UserAct = (typeof USER_ACTS)[number];

/**
 * 409 CONFLICT_STATE의 detail.reason 값 — domain 코드 · 문구는 계약 후속(F-171)이 정한다.
 * needs_owner_confirm = 높은 역할 부여 · 넓히기(Q-6 임시 거절) / last_admin = 사용 중 Admin이 0명이 된다 /
 * not_locked = 잠기지 않은 계정 잠금 해제 / sso_account = SSO 계정 비밀번호 초기화 / already_stopped · not_stopped = 상태 전이 불가
 */
export const CONFLICT_REASONS = ['needs_owner_confirm', 'last_admin', 'not_locked', 'sso_account', 'already_stopped', 'not_stopped'] as const;
export type ConflictReason = (typeof CONFLICT_REASONS)[number];

/**
 * 높은 역할(HIGH_ROLES — 29 R-03) 부여 · 그 역할의 담당 시스템 넓히기 — **Q-6 임시 동작을 모은 한 곳**.
 * 기관 담당자 확인 흐름(org.admin_requests, 설계 211줄)은 표가 없어 사람 확인 Q-6으로 보류됐다(조정자 판정 2026-12-03).
 * 그동안은 보안을 약하게 하지 않도록 그런 요청 전체를 거절한다(일부만 저장하지 않음) — 예외는 첫 기관 담당자(목업 530줄 N-01).
 * Q-6 응답 뒤에는 이 값과 highRoleGate의 needs_owner_confirm 처리(서비스 users.service.ts gateOrThrow)만 바꾸면 된다.
 */
export const HIGH_ROLE_POLICY = 'reject_until_owner_confirm' as const;

export type HighGate =
  | { kind: 'ok' }
  /** 첫 기관 담당자 — 바로 적용 + 감사 ‘첫 기관 담당자 지정’ */
  | { kind: 'boot' }
  /** 기관 담당자 확인이 필요한 부분 — 새로 주는 높은 역할 · 넓히는 담당 시스템 */
  | { kind: 'needs_owner_confirm'; roles: Role[]; systems: string[] };

type Grant = Pick<UserState, 'roles' | 'systems'>;
const isHigh = (r: Role) => HIGH_ROLES.includes(r);

/**
 * 목업 gateHigh(settings.html 521 ~ 531줄)와 같은 판정. prev = 지금 값(등록이면 null), activeOwners = 사용 중(중지 아님 · 기한 안) 기관 담당자 수.
 * 넓히기 = 가진 높은 역할을 유지하면서 담당 시스템을 더함(지금 ‘전체’면 넓히기 없음). 빼기 · 줄이기는 언제나 바로.
 */
/* RED 골격 */ export interface OwnerStanding { status: 'active' | 'stopped' | 'locked'; until: string | null }
export const countsAsActiveOwner = (_s: OwnerStanding, _today: string) => true;
export type FreshActor = import('@neodb/domain').Actor & { sessRev: number; lockUntil: Date | null };
export const actorRecheck = (_f: FreshActor | undefined, _rev: number | null, _now: number): 'revoked' | 'stale' | null => null;
export function highRoleGate(prev: Grant | null, next: Grant, o: { activeOwners: number; targetAfter: OwnerStanding; today: string }): HighGate {
  const activeOwners = o.activeOwners;
  const prevRoles = prev?.roles ?? [];
  const add = next.roles.filter((r) => isHigh(r) && !prevRoles.includes(r));
  const sysAdd = prev && !prev.systems.includes(ALL_SYSTEMS) ? next.systems.filter((c) => !prev.systems.includes(c)) : [];
  const widen = !!prev && next.roles.some((r) => isHigh(r) && prevRoles.includes(r)) && sysAdd.length > 0;
  if (!add.length && !widen) return { kind: 'ok' };
  if (activeOwners === 0 && add.length === 1 && add[0] === 'owner' && !widen) return { kind: 'boot' };
  return { kind: 'needs_owner_confirm', roles: add, systems: widen ? sysAdd : [] };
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
}

export function describeUserChange(prev: UserState, next: UserState): UserChange {
  const roleChg = !same(prev.roles, next.roles);
  const sysChg = !same(prev.systems, next.systems);
  const acctChg = acctText(prev) !== acctText(next) || prev.viewWhy !== next.viewWhy;
  const infoChg = INFO_KEYS.filter((k) => prev[k] !== next[k]);
  const why = [
    roleChg ? `역할 ${roleText(prev.roles)} → ${roleText(next.roles)}` : '',
    sysChg ? `담당 ${sysText(prev.systems)} → ${sysText(next.systems)}` : '',
    acctChg ? `${acctText(prev)} → ${acctText(next)}` : '',
    infoChg.length ? `${infoChg.map((k) => FIELD_LABEL[k]).join(' · ')} 수정` : '',
  ].filter(Boolean).join(' · ');
  const act: UserAct = roleChg ? '역할 변경' : sysChg ? '담당 시스템 변경' : acctChg ? '소속 · 기한 · 조회 범위 변경' : '사용자 정보 수정';
  return {
    changed: roleChg || sysChg || acctChg || infoChg.length > 0,
    act,
    why,
    rolesRemoved: prev.roles.some((r) => !next.roles.includes(r)),
    systemsReduced: !next.systems.includes(ALL_SYSTEMS) && prev.systems.some((s) => !next.systems.includes(s)),
  };
}

/** 자기 보호 칸(15:75 · 14:46) — 역할 · 담당 시스템 · 소속 · 기한 · 조회 범위가 바뀌는가(연락처 · 이름 · 회사 · 부서는 허용) */
export function selfProtectedChange(prev: UserState, next: UserState): boolean {
  return !same(prev.roles, next.roles) || !same(prev.systems, next.systems) || prev.kind !== next.kind || prev.until !== next.until
    || prev.viewScope !== next.viewScope || prev.viewWhy !== next.viewWhy;
}

/** 임시 비밀번호 글자 — 목업 app.js 64줄 tempPassword(헷갈리는 글자 I · l · O · o · 0 · 1 제외) */
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ', LOWER = 'abcdefghijkmnpqrstuvwxyz', DIGIT = '23456789', SPECIAL = '!@#$%*?';
const ALL_CHARS = UPPER + LOWER + DIGIT + SPECIAL;
export const TEMP_PASSWORD_LENGTH = 12;

/**
 * 12자 임시 비밀번호(14:34) — node:crypto 난수(randomInt), 대문자 · 소문자 · 숫자 · 특수문자 하나씩 + 섞기.
 * 비밀번호 규칙(pwProblems — ID · 이름 포함 금지)에 걸리면 다시 만든다. rnd는 시험에서 난수 원천을 바꿀 때만.
 */
export function tempPassword(id: string, name: string, rnd: (n: number) => number = randomInt): string {
  const pick = (s: string) => s[rnd(s.length)]!;
  for (;;) {
    const c = [pick(UPPER), pick(LOWER), pick(DIGIT), pick(SPECIAL)];
    while (c.length < TEMP_PASSWORD_LENGTH) c.push(pick(ALL_CHARS));
    for (let i = c.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      [c[i], c[j]] = [c[j]!, c[i]!];
    }
    const pw = c.join('');
    if (!pwProblems(id, pw, name).length) return pw;
  }
}
