/**
 * 사용자 관리(iam) 응답 오류 → 화면 문구 · 칸 — 설정 › 사용자 · 역할의 모든 요청이 이 함수 하나로 해석한다(지시서 T-P1-09 10번).
 * - 401(무슨 code든) · 403 변경 전용 세션 → session: 그 화면이 세션 종료 표지를 붙여 로그인으로 보낸다(useSessionExit — TP109-14)
 * - 403 FORBIDDEN · FORBIDDEN_STALE_PERMISSION · 소문자 forbidden → stale: ‘권한이 바뀌었습니다 — 새로고침…’(나를 다시 읽는다)
 * - 409 CONFLICT_STATE → detail.reason별 목업 문구(settings.html 696 · 722줄), needs_owner_confirm은 서버 문구(Q-6 보류)
 * - 409 CONFLICT_DUPLICATE · 400 VALIDATION_*(field) → 그 칸. 소문자 · 모르는 code는 서버 문구를 받을 수 없어(api-client가 버림) §11.2 실패 문구
 */
import { ROLE_NAME, USER_AUTH_CHANGE_TEXT, USER_DELETE_HISTORY_KINDS, USER_DELETE_LAST_ADMIN, formatMessage, userDeleteBlocked, type ApiError, type Role, type UserHistory } from '@neodb/domain';
import { isPwChangeOnly, rawCodeOf, type Failed } from './authError';
import { failureSentence } from './failure';
import { actorRefused } from './actor';

export type IamAction = 'create' | 'save' | 'reset' | 'unlock' | 'resume' | 'stop' | 'load' | 'delete' | 'reject';
/** actor = 행위자 거절(409 SESSION_ACTOR_MISMATCH) — 셸이 다시 확인 · 안내, 화면은 보이지 않는다(TP3003-02) */
export type IamFailure = { kind: 'session' } | { kind: 'actor' } | { kind: 'stale'; text: string } | { kind: 'text'; text: string } | { kind: 'field'; field: FormField; text: string } | { kind: 'no_confirmer' };

/** 양식 칸 — settings 화면의 uf-* 칸 이름 */
export type FormField = 'company' | 'org' | 'name' | 'phone' | 'mail' | 'id' | 'kind' | 'until' | 'scwhy' | 'roles' | 'systems' | 'areas' | 'project';

/** 실패 문구의 첫 문장(§11.2 ‘{동작}하지 않았습니다’) */
const HEAD: Record<IamAction, string> = {
  create: '등록하지 않았습니다',
  save: '저장하지 않았습니다',
  reset: '비밀번호를 초기화하지 않았습니다',
  unlock: '잠금을 풀지 않았습니다',
  resume: '계정을 다시 사용하지 않았습니다',
  stop: '사용 중지하지 않았습니다',
  load: '사용자 목록을 불러오지 않았습니다',
  delete: '계정을 삭제하지 않았습니다',
  reject: '요청을 거절하지 않았습니다',
};
/** error.conflict.state의 {action} */
const ACTION_WORD: Record<IamAction, string> = {
  create: '등록',
  save: '저장',
  reset: '비밀번호 초기화',
  unlock: '잠금 해제',
  resume: '다시 사용',
  stop: '사용 중지',
  load: '불러오기',
  delete: '삭제',
  reject: '거절',
};
/** 서버 칸 이름 → 양식 칸 */
const FIELD: Readonly<Record<string, FormField>> = {
  company: 'company',
  org: 'org',
  name: 'name',
  phone: 'phone',
  mail: 'mail',
  id: 'id',
  kind: 'kind',
  until: 'until',
  viewWhy: 'scwhy',
  viewScope: 'scwhy',
  roles: 'roles',
  viewOnly: 'roles',
  systems: 'systems',
  areas: 'areas',
  projectId: 'project',
};

/** 목업 settings.html 696 · 722줄 */
export const LAST_ADMIN_ROLE = '마지막 Admin의 Admin 역할은 뺄 수 없습니다 — 다른 사용자에게 먼저 주세요';
export const LAST_ADMIN_STOP = '마지막 Admin은 중지할 수 없습니다';
/** 삭제 거절 — SSO만 모드의 마지막 비상 로그인 Admin(서버 deleteUser 409 last_admin의 문구 = 인증 변경의 비상 로그인 조건, BH-settings-139) */
export const USER_DELETE_BREAK_GLASS = USER_AUTH_CHANGE_TEXT.no_break_glass_admin;
/** 목업 settings.html 598줄 — 삭제된 계정의 예약 ID */
/** 409 project_ended(T-P4-102) — 그사이 끝난 사업을 골랐다 */
export const PROJECT_ENDED = '끝난 사업은 고를 수 없습니다 — 다른 사업을 고르세요';
/** 409 pending_exists(T-P4-102) — 그 사람의 역할 확인 요청이 이미 대기 중 */
export const PENDING_EXISTS = '이 사람의 역할 확인 요청이 이미 기다리는 중입니다 — 기관 담당자가 확인하거나 요청이 끝난 뒤 다시 저장하세요';
export const RESERVED_ID = '삭제된 계정이 쓰던 ID라 다시 쓸 수 없습니다(기록이 섞이지 않게)';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const reasonOf = (e: ApiError): string | null => (isRecord(e.detail) && typeof e.detail.reason === 'string' ? e.detail.reason : null);
/** 계정 삭제 409 has_history의 detail.history(T-P5-001 iamDeleteUser ③) — 네 종류가 모두 수일 때만 */
function historyOf(e: ApiError): UserHistory | null {
  const h = isRecord(e.detail) ? e.detail.history : null;
  if (!isRecord(h) || !USER_DELETE_HISTORY_KINDS.every((k) => typeof h[k] === 'number')) return null;
  return h as UserHistory;
}

/**
 * 높은 역할 · 넓히기 409(D-017 임시 동작) — 할당 업무 영역 넓히기가 들어 있으면 목업 546 · 553줄 꼴 ‘무엇 — 기관 담당자 확인 필요’,
 * 아니면 서버 문구 그대로(Q-6 보류 — 기존 동작).
 */
function ownerConfirmText(e: ApiError): string {
  const d = isRecord(e.detail) ? e.detail : {};
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  if (!list(d.areas).length) return e.message;
  const roles = list(d.roles).map((r) => ROLE_NAME[r as Role] ?? r);
  const parts = [roles.join(' · '), list(d.systems).length ? '담당 시스템 넓히기' : '', '할당 업무 영역 넓히기'].filter(Boolean);
  return `${parts.join(' · ')} — 기관 담당자 확인 필요(확인 흐름이 생기기 전이라 저장하지 않았습니다)`;
}

export function iamFailure(r: Failed | undefined, action: IamAction): IamFailure {
  const fail = (err?: Pick<ApiError, 'message'>): IamFailure => ({ kind: 'text', text: failureSentence(HEAD[action], err) });
  if (!r) return fail();
  const { status, error: e } = r;
  // 상태 401(무슨 code든) 또는 상태 403 + 정확한 변경 전용 코드만 — 500 등에 코드가 섞여도 세션 갈래가 아니다(TP109-19)
  if (status === 401 || isPwChangeOnly(status, e)) return { kind: 'session' };
  // 업무 409(마지막 관리자 · 중복 등)보다 앞에서
  if (actorRefused(r)) return { kind: 'actor' };
  const raw = rawCodeOf(e);
  if (raw !== null) return raw === 'forbidden' || status === 403 ? { kind: 'stale', text: formatMessage('error.permission.changed') } : fail();
  if (e.code === 'SERVER_INTERNAL' && isRecord(e.detail) && e.detail.reason === 'network') return fail();
  switch (e.code) {
    case 'FORBIDDEN':
    case 'FORBIDDEN_STALE_PERMISSION':
      return { kind: 'stale', text: formatMessage('error.permission.changed') };
    case 'FORBIDDEN_SELF_ROLE_CHANGE':
      return { kind: 'text', text: formatMessage('error.permission.selfRoleChange') };
    case 'CONFLICT_STATE': {
      const reason = reasonOf(e);
      // 계정 삭제의 last_admin은 두 갈래(서버 users.service deleteUser) — 마지막 사용 중 Admin · SSO만 모드의 마지막 비상 로그인 Admin(문구 = 비상 로그인 조건, TP5005-01).
      // 비상 로그인 문구면 그 서버 문구를, 아니면 domain ‘마지막 Admin’(모르는 서버 글자는 그대로 보이지 않는다)
      if (reason === 'last_admin' && action === 'delete') return { kind: 'text', text: e.message === USER_DELETE_BREAK_GLASS ? e.message : USER_DELETE_LAST_ADMIN };
      if (reason === 'last_admin') return { kind: 'text', text: action === 'stop' ? LAST_ADMIN_STOP : LAST_ADMIN_ROLE };
      // 계정 삭제 — 잠근 뒤 다시 센 이력이 있음(목업 745줄) — detail.history로 domain 문구, 못 읽으면 서버 문구
      if (reason === 'has_history') {
        const h = historyOf(e);
        return { kind: 'text', text: h ? userDeleteBlocked(h) : e.message };
      }
      if (reason === 'needs_owner_confirm') return { kind: 'text', text: ownerConfirmText(e) };
      // 높은 역할 부여 · 넓히기를 확인할 기관 담당자가 없음 — 화면이 목업 684줄 띠로 보인다(아무것도 저장되지 않음)
      if (reason === 'no_confirmer') return { kind: 'no_confirmer' };
      if (reason === 'project_ended') return { kind: 'field', field: 'project', text: PROJECT_ENDED };
      if (reason === 'pending_exists') return { kind: 'text', text: PENDING_EXISTS };
      return { kind: 'text', text: formatMessage('error.conflict.state', { action: ACTION_WORD[action] }) };
    }
    case 'CONFLICT_DUPLICATE': {
      const field = e.field === 'mail' ? 'mail' : 'id';
      if (field === 'id' && reasonOf(e) === 'reserved_id') return { kind: 'field', field, text: RESERVED_ID };
      return { kind: 'field', field, text: formatMessage('error.conflict.duplicate', { label: field === 'id' ? 'ID' : '이메일' }) };
    }
  }
  if (status === 400) {
    const field = e.field ? FIELD[e.field] : undefined;
    return field ? { kind: 'field', field, text: e.message } : { kind: 'text', text: e.message };
  }
  if (status >= 500 || status === 0) return fail(e);
  if (status === 403) return fail(e);
  return { kind: 'text', text: e.message };
}
