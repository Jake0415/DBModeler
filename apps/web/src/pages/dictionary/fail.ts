/**
 * 사전 · 공통표준 화면의 요청 실패 — 응답 status · 오류를 들고 다니는 Error와 §11.2 꼴 문구(감사 로그 AuditPage failText와 같은 규칙).
 * domain code면 문구 표대로(서버 detail은 그리지 않음), 소문자 code · 네트워크는 일시적 오류. 401 · 403은 화면이 authRedirect로 넘긴다.
 */
import { ERRORS, formatMessage, type ApiError } from '@neodb/domain';
import { rawCodeOf } from '../../session/authError';
import { failureSentence } from '../../session/failure';

export class ListError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
  ) {
    super(error.message);
  }
}

export function failText(e: unknown, head = '불러오지 못했습니다'): string {
  if (!(e instanceof ListError)) return failureSentence(head);
  const err = e.error;
  const known = rawCodeOf(err) === null && ERRORS[err.code] ? formatMessage(ERRORS[err.code].key) : null;
  return failureSentence(head, known ? { message: known } : undefined);
}

/** 이름 뒤 목적격 조사 — 받침이 있으면 ‘을’, 없거나 한글이 아니면 ‘를’(목업 jo(nm, '을/를')) */
export function eulReul(s: string): string {
  const c = s.charCodeAt(s.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 !== 0 ? '을' : '를';
}
