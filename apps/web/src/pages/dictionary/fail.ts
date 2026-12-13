/**
 * 사전 · 공통표준 화면의 요청 실패 — 응답 status · 오류를 들고 다니는 Error와 §11.2 꼴 문구(감사 로그 AuditPage failText와 같은 규칙).
 * domain code면 문구 표대로(서버 detail은 그리지 않음), 소문자 code · 네트워크는 일시적 오류. 401 · 403은 화면이 authRedirect로 넘긴다.
 */
import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';
import { ERRORS, type ApiError } from '@neodb/domain';
import { domainText, rawCodeOf } from '../../session/authError';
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
  // 자리표시가 있는 문구(예: error.validation.format {label})는 detail · 서버 message로 채운다 — 빠져도 화면을 깨뜨리지 않는다(F-1344)
  const known = rawCodeOf(err) === null && ERRORS[err.code] ? domainText(err) : null;
  return failureSentence(head, known ? { message: known } : undefined);
}

/** 이름 뒤 목적격 조사 — 받침이 있으면 ‘을’, 없거나 한글이 아니면 ‘를’(목업 jo(nm, '을/를')) */
export function eulReul(s: string): string {
  const c = s.charCodeAt(s.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 !== 0 ? '을' : '를';
}

/**
 * 이어 받기 실패 행의 [다시 시도](L-6) — 400(목록 위치 cursor를 읽을 수 없음)이면 같은 cursor를 다시 보내지 않고
 * 필터(질의 열쇠)는 둔 채 첫 쪽부터 다시 받는다: 받은 쪽을 첫 쪽만 남기고 그 쪽을 새로 받는다(첫 쪽 행은 다시 받는 동안 그대로 보인다).
 * 그 밖의 실패(네트워크 · 5xx)는 같은 위치를 다시 받는다.
 */
export function retryNextPage(qc: QueryClient, key: QueryKey, error: unknown, fetchNext: () => unknown): void {
  if (!(error instanceof ListError) || error.status !== 400) {
    void fetchNext();
    return;
  }
  qc.setQueryData<InfiniteData<unknown, unknown>>(key, (d) => (d ? { pages: d.pages.slice(0, 1), pageParams: d.pageParams.slice(0, 1) } : d));
  void qc.refetchQueries({ queryKey: key, exact: true });
}
