/**
 * 요청 ID(오류 ID) 꼴 — 영숫자 · '-' · '_', 1 ~ 64자. API(common/request-id.ts) · api-client(isRequestId)와 같은 규칙(T-P1-16f).
 * 화면은 이 꼴인 값만 글자로 보이고 주소(rid)로 넘긴다 — 오류 화면 주소를 손으로 만든 값 · 엉뚱한 본문 값은 버린다.
 */
const REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const isRequestId = (v: unknown): v is string => typeof v === 'string' && REQUEST_ID.test(v);

/** api-client 실패 오류(ClientError)의 requestId — 꼴이 아니면 undefined */
export function requestIdOf(e: unknown): string | undefined {
  const v = typeof e === 'object' && e !== null ? (e as { requestId?: unknown }).requestId : undefined;
  return isRequestId(v) ? v : undefined;
}
