/**
 * 설정 › 사용자 계정 관리 계약(T-P5-001 · F-1507 · F-1508 · F-1515 · F-1496) — 문구 · 본문 검사 · 순수 판정.
 * operation · 응답 칸은 packages/api-client/contract/fragments/iam-users.openapi.json, 저장 칸은 packages/db iam.users(0042 stop_why · stopped_at · stopped_by).
 * 목업: settings.html 283 · 556 · 630 · 659 · 712 · 727 ~ 733 · 754줄. 서버(002) · 화면(005)이 이 문구를 그대로 쓴다.
 */
import { ROLE_NAME } from './index.js';
import type { AuthMode } from './auth-sso.js';
import type { OrgParsed } from './org.js';
import type { Role } from './index.js';

type Fail = Extract<OrgParsed<never>, { ok: false }>;
const malformed: Fail = { ok: false, code: 'VALIDATION_MALFORMED', message: '요청을 처리하지 않았습니다. 요청 내용이 올바르지 않습니다. 새로고침한 뒤 다시 시도하세요' };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) => Object.keys(o).every((k) => keys.includes(k));
const who = (u: { id: string; name: string }): string => `${u.name} (${u.id})`;

// ---- 계정 중지 사유(F-1507 · BH-settings-118 · 137) ----

/** 중지 사유 최대 길이(StopUserRequest.why — iam.users.stop_why) */
export const USER_STOP_WHY_MAX = 200;
/** 계정 패널 상태 칸 — 중지면 사유(예전 행 · 사유 없는 중지는 ‘사용 중지’만) */
export const userStopNote = (why: string | null | undefined): string => (why?.trim() ? `사용 중지 — ${why.trim()}` : '사용 중지');

// ---- 계정 삭제(F-1508 · BH-settings-130 · 138 ~ 140) ----

/**
 * 삭제를 막는 이력 — 목업 historyOf(settings.html 556줄) 순서. 서버(002) 셈 기준:
 * docs = appr.documents 신청자이거나 결재 이력(appr.doc_history who)에 있는 문서 수 · batches = 엑셀 묶음 — USER_DELETE_RESTRICT_FKS의 네 표(사전 묶음 ·
 * 모델 엑셀 묶음 · 사전 기준본 · 공통 표준 묶음) by 행 수의 합 · audits = audit.events actor_id 중 업무 이력(isUserDeleteAuditAct) · cands = 후보 발생 위치를 남긴
 * 후보 수(dict.candidates places by).
 */
export const USER_DELETE_HISTORY_KINDS = ['docs', 'batches', 'audits', 'cands'] as const;
export type UserDeleteHistoryKind = (typeof USER_DELETE_HISTORY_KINDS)[number];
/**
 * 사용자 행 삭제를 막는 FK(ON DELETE 없음 — 지우면 23503) 전부와 그 이력 종류(TP5001-02). has_history 셈은 이 표의 모든 표를 센다 —
 * 하나라도 빠지면 ‘이력 없음’으로 보였다가 실제 삭제에서 FK로 막힌다. 표가 늘면 여기에 더한다(db 통합 시험 p5-001-iam이 pg_constraint와 맞춰 본다).
 */
export const USER_DELETE_RESTRICT_FKS: readonly { table: string; column: string; constraint: string; kind: UserDeleteHistoryKind }[] = Object.freeze([
  { table: 'intake.dict_batches', column: 'by', constraint: 'dict_batches_by_fk', kind: 'batches' },
  { table: 'intake.batches', column: 'by', constraint: 'batches_by_fk', kind: 'batches' },
  { table: 'intake.dict_baselines', column: 'by', constraint: 'dict_baselines_by_fk', kind: 'batches' },
  { table: 'intake.common_batches', column: 'by', constraint: 'common_batches_by_fk', kind: 'batches' },
]);
export type UserHistory = Record<UserDeleteHistoryKind, number>;
export const USER_DELETE_HISTORY_LABEL: Readonly<Record<UserDeleteHistoryKind, string>> = { docs: '결재 문서', batches: '엑셀 묶음', audits: '감사 기록', cands: '후보' };
/** 계정 사건(로그인 · 비밀번호 · 잠금 · 계정 · 연락처 · 사용자 등록)은 업무 이력이 아니다(목업 556줄 정규식 + 로그인 · 로그아웃 · 세션) */
const ACCOUNT_ACT = /비밀번호|잠김|잠금|사용자 등록|계정|연락처|로그인|로그아웃|세션/;
export const isUserDeleteAuditAct = (act: string): boolean => !ACCOUNT_ACT.test(act);
export const userHistoryParts = (h: UserHistory): string[] => USER_DELETE_HISTORY_KINDS.filter((k) => h[k] > 0).map((k) => `${USER_DELETE_HISTORY_LABEL[k]} ${h[k]}`);
export const userHasHistory = (h: UserHistory): boolean => USER_DELETE_HISTORY_KINDS.some((k) => h[k] > 0);
/** 계정 관리 영역 안내(BH-settings-130 — 목업 659줄) */
export const userDeleteHint = (h: UserHistory): string =>
  userHasHistory(h)
    ? `이력이 있어 삭제할 수 없습니다(${userHistoryParts(h).join(' · ')}) — 퇴사·전출은 사용 중지하세요. 이력과 결재 기록은 그대로 남습니다.`
    : '이력이 없는 계정만 삭제할 수 있습니다. 삭제하면 되돌릴 수 없습니다.';
/** 이력 있는 계정 삭제 거절(BH-settings-138 — 목업 727줄, 409 CONFLICT_STATE reason has_history) */
export const userDeleteBlocked = (h: UserHistory): string => `이력이 있어 삭제할 수 없습니다(${userHistoryParts(h).join(' · ')}) — 사용 중지하세요`;
/** 마지막 Admin 삭제 거절(BH-settings-139 — 목업 728줄, 409 CONFLICT_STATE reason last_admin) */
export const USER_DELETE_LAST_ADMIN = '마지막 Admin은 삭제할 수 없습니다';
/** 삭제 거절 이유(409 CONFLICT_STATE detail.reason) */
export const USER_DELETE_CONFLICTS = ['has_history', 'last_admin'] as const;
export type UserDeleteConflict = (typeof USER_DELETE_CONFLICTS)[number];
/** 확인 띠(BH-settings-140 — 목업 729줄) */
export const userDeleteConfirmText = (name: string, id: string): string => `${name}(${id}) 계정 삭제 — 되돌릴 수 없습니다. 이 ID는 다시 쓸 수 없게 예약됩니다.`;
export const userDeletedToast = (name: string, id: string): string => `${name}(${id}) 계정을 삭제했습니다 · 감사 로그에 기록`;
export const USER_DELETE_AUDIT_ACT = '사용자 삭제';
/** 삭제 감사 행 — 지운 계정의 식별 칸만 before에(비밀번호 해시 · 세션은 넣지 않는다), after null */
export interface UserDeleteSnapshot { id: string; name: string; roles: readonly Role[]; systems: readonly string[]; kind: string; auth: string; mail: string }
export function userDeleteAuditRow(u: UserDeleteSnapshot) {
  return {
    act: USER_DELETE_AUDIT_ACT, target: who(u), why: '이력 없는 계정', kind: 'admin' as const,
    before: { id: u.id, name: u.name, roles: [...u.roles], systems: [...u.systems], kind: u.kind, auth: u.auth, mail: u.mail }, after: null,
  };
}
/** 삭제 요청 본문 { confirmId } — 경로 id와 같아야 한다(대소문자 무시 — ID는 소문자로 저장) */
export function parseUserDelete(body: unknown, id: string): OrgParsed<{ confirmId: string }> {
  if (!isObj(body) || !onlyKeys(body, ['confirmId'])) return malformed;
  const v = body.confirmId;
  if (v === undefined || (typeof v === 'string' && !v.trim())) return { ok: false, field: 'confirmId', code: 'VALIDATION_REQUIRED_INPUT', message: '삭제할 계정 ID를 입력하세요' };
  if (typeof v !== 'string' || v.trim().toLowerCase() !== id.toLowerCase()) return { ok: false, field: 'confirmId', code: 'VALIDATION_FORMAT', message: '삭제하지 않았습니다. 계정 ID가 맞지 않습니다' };
  return { ok: true, value: { confirmId: id.toLowerCase() } };
}

// ---- 담당 시스템 꼬리표 · 사용 중지 안내(BH-settings-128 · 149) ----

export const USER_SYS_STATES = ['active', 'stopped', 'deleted'] as const;
export type UserSysState = (typeof USER_SYS_STATES)[number];
const DAY = 86_400_000;
/** 영구 삭제까지 남은 날(KST 날짜 기준 — 목업 leftDays). 0 이하 = 오늘 */
const leftDays = (purgeAt: string, today: string): number => {
  const p = new Date(new Date(purgeAt).getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  return Math.round((Date.parse(`${p}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
};
/** 담당 시스템 고르기 옵션 꼬리표(목업 settings.html 282 · 283줄 sysTag) — today = KST 날짜 */
export function userSysTag(s: { state: UserSysState; purgeAt: string | null }, today: string): string {
  if (s.state === 'deleted') {
    const n = s.purgeAt ? leftDays(s.purgeAt, today) : 0;
    return ` (삭제됨 · ${n > 0 ? `${n}일 뒤 영구 삭제` : '오늘 영구 삭제'})`;
  }
  return s.state === 'stopped' ? ' (사용 중지)' : '';
}
/** 사용 중지한 시스템을 담당하는 계정 안내(목업 630줄) — 없으면 null */
export const stoppedSysNote = (names: readonly string[]): string | null => (names.length ? `사용 중지한 시스템: ${names.join(', ')} — 담당은 그대로 남습니다` : null);

// ---- 결재 공백 경고(BH-settings-129 — 목업 733줄 warnGaps) ----

/** 공백 단계 이름(목업 app.js 212줄 STEP_NAME) */
export const APPR_GAP_STEP_NAME = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인' } as const;
export type ApprGapStep = keyof typeof APPR_GAP_STEP_NAME;
/** 시스템마다 모델 확정 결재선 공백(rules lineGaps — 그 시스템의 업무 영역 하나로 type model 문서, 신청자 없음 '_none') */
export interface ApprGap { code?: string; name: string; steps: readonly ApprGapStep[] }
export const apprGapText = (gaps: readonly ApprGap[]): string | null =>
  gaps.length
    ? `결재 담당자가 없는 시스템이 생겼습니다 — ${gaps.map((g) => `${g.name}: ${g.steps.map((s) => APPR_GAP_STEP_NAME[s]).join(' · ')}`).join(' / ')}. 모델 확정 결재가 멈춥니다. 담당 시스템을 지정하세요`
    : null;

// ---- 역할 변경 요청 띠(BH-settings-121 ~ 123 — 목업 712 · 754줄) ----

export const ROLE_CHANGE_REJECT_AUDIT_ACT = '역할 요청 거절';
/** 거절하면 본인에게 가는 알림 제목 — label = domain roleChangeLabel */
export const roleChangeRejectedTitle = (label: string): string => `역할 변경 요청 거절 — ${label}`;
export const roleChangeRejectToast = (name: string): string => `${name}의 요청을 거절했습니다 — 알림을 보냈습니다`;
/** 저장으로 요청이 채워지면 본인에게 가는 알림 제목 — 저장 뒤 역할 이름(목업 712줄 u.roles.map(ROLE_NAME).join('·')) */
export const roleChangeDoneTitle = (roles: readonly Role[]): string => `역할 변경 요청 처리됨 — ${roles.map((r) => ROLE_NAME[r]).join('·')}`;
export const ROLE_CHANGE_ADMIN_DENY = 'Admin 권한이 없어 처리할 수 없습니다';

// ---- 인증 방식 변경(F-1515 · BH-settings-079) ----

export const USER_AUTH_KINDS = ['local', 'sso'] as const;
export type UserAuthKind = (typeof USER_AUTH_KINDS)[number];
export const USER_AUTH_WHY_MAX = 200;
export function parseUserAuthChange(body: unknown): OrgParsed<{ auth: UserAuthKind; why: string }> {
  if (!isObj(body) || !onlyKeys(body, ['auth', 'why'])) return malformed;
  if (typeof body.auth !== 'string' || !(USER_AUTH_KINDS as readonly string[]).includes(body.auth)) return { ok: false, field: 'auth', code: 'VALIDATION_REQUIRED_SELECT', message: '인증 방식을 고르세요' };
  const w = body.why;
  if (w !== undefined && typeof w !== 'string') return { ok: false, field: 'why', code: 'VALIDATION_FORMAT', message: 'why 형식이 맞지 않습니다' };
  const why = (w ?? '').trim();
  if (!why) return { ok: false, field: 'why', code: 'VALIDATION_REQUIRED_INPUT', message: '변경 사유를 입력하세요' };
  if (why.length > USER_AUTH_WHY_MAX) return { ok: false, field: 'why', code: 'VALIDATION_FORMAT', message: `${USER_AUTH_WHY_MAX}자 이내로 입력하세요` };
  return { ok: true, value: { auth: body.auth as UserAuthKind, why } };
}
/** 거절 이유 — self 403 FORBIDDEN_SELF_ROLE_CHANGE, same 200 changed false(쓰기 · 감사 없음), sso_off · no_break_glass_admin 409 CONFLICT_STATE */
export const USER_AUTH_DENIES = ['self', 'same', 'sso_off', 'no_break_glass_admin'] as const;
export type UserAuthDeny = (typeof USER_AUTH_DENIES)[number];
export const USER_AUTH_CHANGE_TEXT: Readonly<Record<UserAuthDeny, string>> = {
  self: '자기 인증 방식은 바꿀 수 없습니다',
  same: '바뀐 것이 없습니다',
  sso_off: '저장하지 않았습니다. SSO를 쓰지 않는 설정입니다. 인증 방식을 ‘+ SSO 선택’ 또는 ‘SSO만’으로 바꾼 뒤 하세요',
  no_break_glass_admin: 'SSO만 쓰려면 비상 로그인할 수 있는 관리자(ID · 비밀번호 계정, 사용 중)가 한 명 이상 있어야 합니다',
};
/**
 * 인증 방식 변경 판정 — breakGlassLeft = 변경 뒤 남는 비상 로그인 Admin 수(rules breakGlassAdmins에서 대상을 바꾼 결과로 센 값 — 서버가 저장 트랜잭션 안에서).
 * SSO → ID · 비밀번호(되돌리기)는 모드와 상관없이 된다.
 */
export function userAuthChangeDeny(i: { self: boolean; from: UserAuthKind; to: UserAuthKind; mode: AuthMode; breakGlassLeft: number }): UserAuthDeny | null {
  if (i.self) return 'self';
  if (i.from === i.to) return 'same';
  if (i.to === 'sso' && i.mode === 'local') return 'sso_off';
  if (i.mode === 'sso' && i.breakGlassLeft < 1) return 'no_break_glass_admin';
  return null;
}
export const USER_AUTH_AUDIT_ACT = '인증 방식 변경';
export const userAuthAuditRow = (u: { id: string; name: string }, from: UserAuthKind, to: UserAuthKind, why: string) => ({
  act: USER_AUTH_AUDIT_ACT, target: who(u), why, kind: 'admin' as const, before: { auth: from }, after: { auth: to },
});

// ---- 위험 조합 역할 부여 사유(F-1496 · D-155) ----

/** 위험 조합 사유 최대 길이(CreateUserRequest · UpdateUserRequest riskyWhy) */
export const RISKY_WHY_MAX = 200;
/** 사유가 필요한가 — 저장 뒤 rules riskyCombo 문구가 있고 저장 전과 다를 때(새로 생기거나 다른 조합으로 바뀜) */
export const riskyWhyNeeded = (before: string | null, after: string | null): boolean => after !== null && after !== before;
