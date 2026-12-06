/**
 * 사용자 관리(iam) 응답 오류 → 화면 문구 · 칸 — 설정 › 사용자 · 역할의 모든 요청이 이 함수 하나로 해석한다(지시서 T-P1-09 10번).
 * - 401(무슨 code든) · 403 변경 전용 세션 → session: 그 화면이 세션 종료 표지를 붙여 로그인으로 보낸다(useSessionExit — TP109-14)
 * - 403 FORBIDDEN · FORBIDDEN_STALE_PERMISSION · 소문자 forbidden → stale: ‘권한이 바뀌었습니다 — 새로고침…’(나를 다시 읽는다)
 * - 409 CONFLICT_STATE → detail.reason별 목업 문구(settings.html 696 · 722줄), needs_owner_confirm은 서버 문구(Q-6 보류)
 * - 409 CONFLICT_DUPLICATE · 400 VALIDATION_*(field) → 그 칸. 소문자 · 모르는 code는 서버 문구를 받을 수 없어(api-client가 버림) §11.2 실패 문구
 */
import { formatMessage, type ApiError } from '@neodb/domain';
import { isPwChangeOnly, rawCodeOf, type Failed } from './authError';
import { failureSentence } from './failure';

export type IamAction = 'create' | 'save' | 'reset' | 'unlock' | 'resume' | 'stop' | 'load';
export type IamFailure = { kind: 'session' } | { kind: 'stale'; text: string } | { kind: 'text'; text: string } | { kind: 'field'; field: FormField; text: string };

/** 양식 칸 — settings 화면의 uf-* 칸 이름 */
export type FormField = 'company' | 'org' | 'name' | 'phone' | 'mail' | 'id' | 'kind' | 'until' | 'scwhy' | 'roles' | 'systems';

/** 실패 문구의 첫 문장(§11.2 ‘{동작}하지 않았습니다’) */
const HEAD: Record<IamAction, string> = {
  create: '등록하지 않았습니다',
  save: '저장하지 않았습니다',
  reset: '비밀번호를 초기화하지 않았습니다',
  unlock: '잠금을 풀지 않았습니다',
  resume: '계정을 다시 사용하지 않았습니다',
  stop: '사용 중지하지 않았습니다',
  load: '사용자 목록을 불러오지 않았습니다',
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
};

/** 목업 settings.html 696 · 722줄 */
export const LAST_ADMIN_ROLE = '마지막 Admin의 Admin 역할은 뺄 수 없습니다 — 다른 사용자에게 먼저 주세요';
export const LAST_ADMIN_STOP = '마지막 Admin은 중지할 수 없습니다';
/** 목업 settings.html 598줄 — 삭제된 계정의 예약 ID */
export const RESERVED_ID = '삭제된 계정이 쓰던 ID라 다시 쓸 수 없습니다(기록이 섞이지 않게)';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const reasonOf = (e: ApiError): string | null => (isRecord(e.detail) && typeof e.detail.reason === 'string' ? e.detail.reason : null);

export function iamFailure(r: Failed | undefined, action: IamAction): IamFailure {
  const fail = (err?: Pick<ApiError, 'message'>): IamFailure => ({ kind: 'text', text: failureSentence(HEAD[action], err) });
  if (!r) return fail();
  const { status, error: e } = r;
  // 상태 401(무슨 code든) 또는 상태 403 + 정확한 변경 전용 코드만 — 500 등에 코드가 섞여도 세션 갈래가 아니다(TP109-19)
  if (status === 401 || isPwChangeOnly(status, e)) return { kind: 'session' };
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
      if (reason === 'last_admin') return { kind: 'text', text: action === 'stop' ? LAST_ADMIN_STOP : LAST_ADMIN_ROLE };
      if (reason === 'needs_owner_confirm') return { kind: 'text', text: e.message };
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
