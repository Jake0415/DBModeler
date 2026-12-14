/**
 * org 계약(T-P4-101) — 사업 · 관리 변경 확인 요청(org.admin_requests) · 기관 정보.
 * 기준: 목업 app.js 1467 ~ 1478줄(관리 변경 확인 — getAdminReqs · canConfirmAR · arStale · applyAdminReq) · 1480줄(사업 PROJ0) ·
 * settings.html 470 ~ 553줄(결재 정책 느슨해짐 · gateHigh · askHigh) · 767 ~ 815줄(사업 목록 · 사업 종료) · approvals.html 219 ~ 245줄(확인 요청 탭) ·
 * mypage.html 192 ~ 205줄(이름 · 부서 수정 요청 — D-123 ⑦로 같은 표에 합침). 결정: D-017(높은 역할 확인 흐름) · D-123 ⑥(기한 = 설정값) · ⑦.
 * 판정(느슨해짐 · 확인 가능자 · 시작 값 바뀜 · 상태 전이 · 영향)은 @neodb/rules org.ts — 여기는 모양 · 값 목록 · 문구 · 입력 검사.
 */
import type { Role } from './index.js';
import { SYSTEM_CODE_RE } from './catalog.js';

/** 관리 변경 종류 — 정책 느슨해짐 · 높은 역할 부여 · 높은 역할 담당 넓히기(담당 시스템 · 할당 업무 영역) · 이름 · 부서 수정(D-123 ⑦) */
export const ADMIN_REQUEST_KINDS = ['policy_loosen', 'role_grant', 'role_widen', 'profile', 'role_change'] as const;
export type AdminRequestKind = (typeof ADMIN_REQUEST_KINDS)[number];
export const ADMIN_REQUEST_KIND_LABEL: Record<AdminRequestKind, string> = {
  policy_loosen: '결재 정책 느슨해짐', role_grant: '높은 역할 부여', role_widen: '높은 역할 담당 넓히기', profile: '이름 · 부서 수정', role_change: '역할 · 담당 변경',
};

/**
 * 상태 — wait(확인 대기)에서만 움직인다. ok = 확인하고 적용 · no = 거절(사유) · withdrawn = 신청자가 취소 · expired = 기한 지나 자동 취소(worker) ·
 * stale = 확인하는 순간 시작 값이 바뀌어 적용하지 않음(목업 arStale — Codex R-01). 끝난 상태는 다시 바뀌지 않는다(rules adminRequestNext).
 */
export const ADMIN_REQUEST_STATUSES = ['wait', 'ok', 'no', 'withdrawn', 'expired', 'stale'] as const;
export type AdminRequestStatus = (typeof ADMIN_REQUEST_STATUSES)[number];
export const ADMIN_REQUEST_ACTIONS = ['confirm', 'reject', 'withdraw', 'expire'] as const;
export type AdminRequestAction = (typeof ADMIN_REQUEST_ACTIONS)[number];

export const isAdminRequestOpen = (s: AdminRequestStatus): boolean => s === 'wait';

/** 화면 상태 이름(목업 approvals.html 225줄 ST) — 자동 취소는 지금 기한 설정값으로 */
export function adminRequestStatusLabel(s: AdminRequestStatus, ttlDays: number = ADMIN_REQUEST_TTL_DAYS_DEFAULT): string {
  switch (s) {
    case 'wait': return '확인 대기';
    case 'ok': return '확인됨 · 적용';
    case 'no': return '거절';
    case 'withdrawn': return '요청 취소';
    case 'expired': return `${ttlDays}일 지나 자동 취소`;
    case 'stale': return '값이 바뀌어 적용 안 함';
  }
}

/** 확인 기한(D-123 ⑥ — 설정값) — 기본 7일(목업 AR_DAYS). 개발 · 시험 환경은 환경 변수로 당긴다(소수 허용, 30일 상한) */
export const ADMIN_REQUEST_TTL_DAYS_DEFAULT = 7;
export const ADMIN_REQUEST_TTL_DAYS_MAX = 30;
export const ADMIN_REQUEST_TTL_ENV = 'NEODB_ADMIN_REQUEST_TTL_DAYS';
/** 환경 변수 값 → 일 수. 비었거나 0 이하 · 숫자가 아님 · 상한 초과면 기본값 */
export function adminRequestTtlDays(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return ADMIN_REQUEST_TTL_DAYS_DEFAULT;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n <= ADMIN_REQUEST_TTL_DAYS_MAX ? n : ADMIN_REQUEST_TTL_DAYS_DEFAULT;
}
/** 신청 시각 + 기한 → 자동 취소 시각(ISO). 저장은 org.admin_requests.until — 신청 때 정해지고 설정을 바꿔도 이미 낸 요청은 그대로 */
export function adminRequestDeadline(atIso: string, days: number): string {
  return new Date(Date.parse(atIso) + Math.round(days * 86_400_000)).toISOString();
}

const seqNo = (prefix: string, width: number) => (n: number): string => {
  if (!Number.isInteger(n) || n < 1) throw new Error(`번호는 1 이상 정수여야 합니다: ${n}`);
  return `${prefix}-${String(n).padStart(width, '0')}`;
};
/** 화면 번호 — AR-001(목업 createAdminReq). 서버는 시퀀스 org.admin_request_seq 값으로 만든다 */
export const adminRequestNo = seqNo('AR', 3);
/** 사업 ID — PJ-01(목업 PROJ0 · pj-add). 서버는 잠근 뒤 가장 큰 번호 + 1 */
export const projectNo = seqNo('PJ', 2);

/**
 * 확인할 수 없는 이유(403 FORBIDDEN detail.reason) — 신청자 본인 · 역할 · 정보를 받는 사람 · 확인 권한 없음.
 * 이름 · 부서 수정은 신청자 = 받는 사람이라 둘 다 self_request로 센다(rules adminConfirmDeny 순서).
 */
export const ADMIN_REQUEST_DENY = ['self_request', 'self_target', 'no_perm'] as const;
export type AdminRequestDeny = (typeof ADMIN_REQUEST_DENY)[number];
export const ADMIN_REQUEST_DENY_TEXT: Record<AdminRequestDeny, string> = {
  self_request: '내가 신청한 변경은 확인할 수 없습니다',
  self_target: '나에게 주는 역할은 내가 확인할 수 없습니다',
  no_perm: '기관 담당자가 확인합니다',
};

/**
 * 409 CONFLICT_STATE detail.reason — already_decided = 이미 처리됨(detail.status = 지금 상태 · 기한이 지났으면 expired로 바뀐 뒤) ·
 * no_confirmer = 확인할 수 있는 다른 사람이 없어 요청을 만들지 않음(목업 ‘확인할 기관 담당자(나 말고)가 없습니다 — 바꾸지 않았습니다’) ·
 * pending_exists = 같은 대상의 같은 종류 요청이 이미 대기(이름 · 부서 수정은 하나만 — 목업 ‘처리 중인 요청이 이미 있습니다’) ·
 * no_change = 바뀐 것이 없음 · stale = 확인 직전 시작 값이 바뀜(status stale + 감사 기록을 저장한 뒤 409 — detail.status stale, rules adminRequestNext · D-130 ④) ·
 * request_changed = 내 이름 · 부서 요청 취소에서 화면이 본 요청과 지금 대기 요청이 다름(rules profileWithdrawCheck — F11-05) ·
 * not_applied = 역할 · 시스템 변경 요청(role_change)을 Admin이 아직 반영하지 않고 확인함 — 저장하지 않고 대기 그대로(detail.status wait, rules roleChangeConfirmCheck — TP4201-05 · D-144 ④).
 */
export const ADMIN_REQUEST_CONFLICTS = ['already_decided', 'no_confirmer', 'pending_exists', 'no_change', 'stale', 'request_changed', 'not_applied'] as const;
export type AdminRequestConflict = (typeof ADMIN_REQUEST_CONFLICTS)[number];

/** before · after 칸 이름(목업 approvals.html 상세 표) */
export const ADMIN_REQUEST_FIELD_LABEL = {
  roles: '역할', systems: '담당 시스템', areas: '할당 업무 영역', finalDict: '사전 최종 승인', finalModel: '모델 확정 최종 승인', selfAppr: '자기 승인', name: '이름', org: '부서명',
} as const;

/** 결재 정책의 느슨해지는 칸 — finalModel = 시스템 코드 → 모델 확정 최종 승인(catalog.systems.final_model, 없는 키 = 켬) */
export interface PolicyLoosenValues { finalDict?: boolean; selfAppr?: boolean; finalModel?: Record<string, boolean> }
/** 역할 · 담당 — 변경 전 전체 값과 확인되면 적용할 전체 값(부분이 아님 — 목업 applyAdminReq가 그대로 덮는다) */
export interface RoleGrantValues { roles: Role[]; systems: string[]; areas: string[] }
export interface ProfileValues { name: string; org: string }
/** 역할 · 시스템 변경 요청(T-P4-201 · F-1260) — after = 바라는 것, before = 요청 때 역할 · 담당(RoleGrantValues — 바뀌면 stale) */
export type RoleChangeValues = { want: 'role'; role: RoleChangeRole } | { want: 'system'; system: string } | { want: 'off' };
export type AdminRequestValues = PolicyLoosenValues | RoleGrantValues | ProfileValues | RoleChangeValues;

/** 관리 변경 확인 요청 한 건(API 응답 — org.openapi.json AdminRequest) */
export interface AdminRequest {
  id: string;
  no: string;
  kind: AdminRequestKind;
  status: AdminRequestStatus;
  title: string;
  requester: string;
  requesterName: string;
  /** 역할 · 정보를 받는 사람(정책은 null, 이름 · 부서 수정은 신청자 자신) */
  target: string | null;
  targetName: string | null;
  why: string;
  impact: string;
  before: AdminRequestValues;
  after: AdminRequestValues;
  createdAt: string;
  /** 자동 취소 시각 */
  until: string;
  decidedAt: string | null;
  decidedBy: string | null;
  decidedByName: string | null;
  /** 거절 사유 */
  rejectWhy: string | null;
  rev: number;
}

type Fail = { ok: false; field?: string; code: 'VALIDATION_REQUIRED_INPUT' | 'VALIDATION_REQUIRED_SELECT' | 'VALIDATION_FORMAT' | 'VALIDATION_MALFORMED'; message: string };
export type OrgParsed<T> = { ok: true; value: T } | Fail;
const malformed: Fail = { ok: false, code: 'VALIDATION_MALFORMED', message: '요청을 처리하지 않았습니다. 요청 내용이 올바르지 않습니다. 새로고침한 뒤 다시 시도하세요' };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) => Object.keys(o).every((k) => keys.includes(k));
/** 글자 칸 — 없음 · 글자가 아님은 형식 오류, 앞뒤 공백을 뺀 뒤 비었으면 필수 입력, 상한 초과는 형식 오류 */
function text(o: Record<string, unknown>, field: string, max: number, required: string | null): OrgParsed<string> {
  const v = o[field];
  if (v === undefined && required === null) return { ok: true, value: '' };
  if (typeof v !== 'string') return { ok: false, field, code: 'VALIDATION_FORMAT', message: `${field} 형식이 맞지 않습니다` };
  const t = v.trim();
  if (!t && required !== null) return { ok: false, field, code: 'VALIDATION_REQUIRED_INPUT', message: required };
  if (t.length > max) return { ok: false, field, code: 'VALIDATION_FORMAT', message: `${max}자 이내로 입력하세요` };
  return { ok: true, value: t };
}

/** 이름 · 부서 수정 요청(mypage.html 113 ~ 116줄 maxlength · 199줄 오류 문구) */
export const PROFILE_REQUEST_LIMITS = { name: 30, org: 50, why: 1000 } as const;
export interface ProfileRequestBody { name: string; org: string; why: string }
export function parseProfileRequest(body: unknown, now: ProfileValues): OrgParsed<ProfileRequestBody> {
  if (!isObj(body) || !onlyKeys(body, ['name', 'org', 'why'])) return malformed;
  const name = text(body, 'name', PROFILE_REQUEST_LIMITS.name, '이름을 입력하세요');
  if (!name.ok) return name;
  const org = text(body, 'org', PROFILE_REQUEST_LIMITS.org, '부서명을 입력하세요');
  if (!org.ok) return org;
  if (name.value === now.name && org.value === now.org) return { ok: false, field: 'name', code: 'VALIDATION_FORMAT', message: '바뀐 내용이 없습니다 — 이름이나 부서명을 고치세요' };
  const why = text(body, 'why', PROFILE_REQUEST_LIMITS.why, '사유를 입력하세요');
  if (!why.ok) return why;
  return { ok: true, value: { name: name.value, org: org.value, why: why.value } };
}

/**
 * 역할 · 시스템 변경 요청(T-P4-201 · F-1260 · D-123 ⑦ — org.admin_requests 요청 종류 role_change, 목업 mypage.html 119 ~ 123 · 187 ~ 210줄).
 * 받는 사람 = 신청자 자신(target = requester), 처리 = Admin(users — 목업 ‘관리자에게 요청’). 사람마다 대기 중인 요청은 하나(0038 admin_requests_rolechg_open_uq — 둘째는 409 pending_exists).
 * **확인해도 역할을 바로 바꾸지 않는다** — Admin이 설정 › 사용자에서 바꾸고(높은 역할이면 두 사람 확인 role_grant · role_widen을 거친다) 이 요청을 ‘확인(처리함)’ 또는 거절한다.
 * 고를 수 있는 값은 rules roleChangeOptions(내게 없는 역할 추가 · 담당 아닌 사용 중 시스템 · 역할 해제) — 서버는 rules roleChangeDeny로 다시 본다.
 */
export const ROLE_CHANGE_ROLES = ['owner', 'da', 'modeler', 'admin'] as const satisfies readonly Role[];
export type RoleChangeRole = (typeof ROLE_CHANGE_ROLES)[number];
export const ROLE_CHANGE_WANTS = ['role', 'system', 'off'] as const;
export type RoleChangeWant = (typeof ROLE_CHANGE_WANTS)[number];
export const ROLE_CHANGE_ROLE_LABEL: Record<RoleChangeRole, string> = { owner: '기관 담당자 추가', da: 'DA 추가', modeler: '모델러 추가', admin: 'Admin 추가' };
export const ROLE_CHANGE_OFF_LABEL = '역할 해제';
/** 요청 종류 이름(목업 RQ 목록 글자) — sysName = 시스템 코드 → 이름(없으면 코드) */
export function roleChangeLabel(v: RoleChangeValues, sysName: Readonly<Record<string, string>>): string {
  if (v.want === 'role') return ROLE_CHANGE_ROLE_LABEL[v.role];
  if (v.want === 'system') return `담당 시스템 추가 — ${sysName[v.system] ?? v.system}`;
  return ROLE_CHANGE_OFF_LABEL;
}
/** 요청 제목 · Admin 알림 제목(목업 210줄 ‘역할 · 담당 변경 요청 — {이름}: {역할}’) */
export const roleChangeTitle = (name: string, label: string): string => `역할 · 담당 변경 요청 — ${name}: ${label}`;
/** 요청 토스트(목업 210줄) — 받침에 맞는 조사는 화면이 붙인다 */
export const ROLE_CHANGE_SENT = '관리자에게 요청했습니다 — 처리되면 알림으로 알려 드립니다';
export const ROLE_CHANGE_WITHDRAWN = '역할 변경 요청을 취소했습니다';
export const ROLE_CHANGE_WHY_MAX = 1000;
export type RoleChangeBody = RoleChangeValues & { why: string };
export function parseRoleChangeRequest(body: unknown): OrgParsed<RoleChangeBody> {
  if (!isObj(body)) return malformed;
  const want = body.want;
  if (typeof want !== 'string' || !(ROLE_CHANGE_WANTS as readonly string[]).includes(want)) return { ok: false, field: 'want', code: 'VALIDATION_REQUIRED_SELECT', message: '요청 역할을 고르세요' };
  const keys = want === 'role' ? ['want', 'role', 'why'] : want === 'system' ? ['want', 'system', 'why'] : ['want', 'why'];
  if (!onlyKeys(body, keys)) return malformed;
  let v: RoleChangeValues;
  if (want === 'role') {
    if (typeof body.role !== 'string' || !(ROLE_CHANGE_ROLES as readonly string[]).includes(body.role)) return { ok: false, field: 'role', code: 'VALIDATION_REQUIRED_SELECT', message: '요청 역할을 고르세요' };
    v = { want, role: body.role as RoleChangeRole };
  } else if (want === 'system') {
    if (typeof body.system !== 'string' || !SYSTEM_CODE_RE.test(body.system)) return { ok: false, field: 'system', code: 'VALIDATION_REQUIRED_SELECT', message: '요청 역할을 고르세요' };
    v = { want, system: body.system };
  } else v = { want: 'off' };
  const why = text(body, 'why', ROLE_CHANGE_WHY_MAX, '사유를 입력해야 합니다');
  if (!why.ok) return why;
  return { ok: true, value: { ...v, why: why.value } };
}

/** 기관 정보(settings.html 58줄 — 기관명 · 기관 사전 이름). SMTP 서버 · 발신 주소는 T-P4-301 몫이라 여기서 받지 않는다(F-779) */
export const ORG_INFO_LIMITS = { name: 100, dictName: 50 } as const;
export interface OrgInfoBody { name: string; dictName: string }
export interface OrgInfo extends OrgInfoBody { rev: number; updatedAt: string | null; updatedBy: string | null }
export function parseOrgInfo(body: unknown): OrgParsed<OrgInfoBody> {
  if (!isObj(body) || !onlyKeys(body, ['name', 'dictName'])) return malformed;
  const name = text(body, 'name', ORG_INFO_LIMITS.name, '기관명을 입력하세요');
  if (!name.ok) return name;
  const dictName = text(body, 'dictName', ORG_INFO_LIMITS.dictName, '기관 사전 이름을 입력하세요');
  if (!dictName.ok) return dictName;
  return { ok: true, value: { name: name.value, dictName: dictName.value } };
}

/** 사업(N-03) — 외주 · 감리 계정이 속하는 단위. 내부 직원(in)은 사업 구분이 아니다(계정 소속만) */
export const PROJECT_KINDS = ['out', 'aud'] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];
export const PROJECT_LIMITS = { name: 100, vendor: 100, systems: 50 } as const;
export interface ProjectCreateBody { name: string; vendor: string; kind: ProjectKind; from: string; to: string; systems: string[] }
export interface Project extends ProjectCreateBody {
  id: string;
  /** 끝난 날(사업 종료) — null = 진행 중. 끝난 사업은 계정 양식에서 고를 수 없다 */
  endedAt: string | null;
  endWhy: string | null;
  /** 중지되지 않은 연결 계정 수(목업 cnt) */
  accounts: number;
  rev: number;
}
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const isDate = (v: unknown): v is string => typeof v === 'string' && DATE_RE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
const PJ_MSG = '사업명을 입력하고 시작일 · 종료일(시작일 뒤)을 고르세요';
/** 사업 등록(settings.html pj-add). 대상 시스템 = 시스템 코드(‘전체’ 아님 · 겹침 없음) — 있는 시스템인지는 서버가 본다 */
export function parseProjectCreate(body: unknown): OrgParsed<ProjectCreateBody> {
  if (!isObj(body) || !onlyKeys(body, ['name', 'vendor', 'kind', 'from', 'to', 'systems'])) return malformed;
  const name = text(body, 'name', PROJECT_LIMITS.name, PJ_MSG);
  if (!name.ok) return name;
  const vendor = text(body, 'vendor', PROJECT_LIMITS.vendor, null);
  if (!vendor.ok) return vendor;
  if (!(PROJECT_KINDS as readonly unknown[]).includes(body.kind)) return { ok: false, field: 'kind', code: 'VALIDATION_FORMAT', message: '구분은 외주 · 감리 중 하나입니다' };
  if (!isDate(body.from)) return { ok: false, field: 'from', code: 'VALIDATION_FORMAT', message: PJ_MSG };
  if (!isDate(body.to) || body.to < body.from) return { ok: false, field: 'to', code: 'VALIDATION_FORMAT', message: PJ_MSG };
  const s = body.systems;
  if (!Array.isArray(s) || !s.length) return { ok: false, field: 'systems', code: 'VALIDATION_REQUIRED_SELECT', message: '대상 시스템을 고르세요' };
  if (s.length > PROJECT_LIMITS.systems || s.some((x) => typeof x !== 'string' || !x.trim() || x === '전체') || new Set(s).size !== s.length) {
    return { ok: false, field: 'systems', code: 'VALIDATION_FORMAT', message: '대상 시스템 형식이 맞지 않습니다' };
  }
  return { ok: true, value: { name: name.value, vendor: vendor.value, kind: body.kind as ProjectKind, from: body.from, to: body.to, systems: s as string[] } };
}

/**
 * 사업 종료 409 CONFLICT_STATE detail.reason(목업 openPjEnd pje-go) — pick_required = 중지할 계정을 고르지 않음 · heir_required = 인계할 일이 있는데
 * 인수자 없음 · heir_invalid = 인수자 조건(내부 · 사용 중 · 모델러 · 대상 시스템 편집 가능 · 중지 대상 아님)에 맞지 않음 · heir_in_line = 인수자가
 * 넘겨받을 신청의 결재선에 있음(CI-14 — 직무 분리, detail.docs) · last_admin = 마지막 Admin 중지 · project_ended = 이미 끝난 사업
 */
export const PROJECT_CLOSE_CONFLICTS = ['pick_required', 'heir_required', 'heir_invalid', 'heir_in_line', 'last_admin', 'project_ended'] as const;
export type ProjectCloseConflict = (typeof PROJECT_CLOSE_CONFLICTS)[number];
