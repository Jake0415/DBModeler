import { randomBytes } from 'node:crypto';

/**
 * 요청 ID(인프라 03 §관측 · 설계 01 구조화 로그) — 응답 헤더 · 오류 로그(error.filter reqId) · 5xx 오류 본문(requestId)에 같은 값.
 * - 받은 X-Request-Id(nginx가 만든 $request_id 등)가 안전한 꼴이면 그대로 쓴다 — 영숫자 · `-` · `_`, 1 ~ 64자.
 *   줄바꿈 · 공백 · `=` 같은 글자를 막아 로그 한 줄에 다른 필드를 끼워 넣지 못하게 한다(로그 주입).
 * - 아니면(없음 · 여러 값 · 꼴 밖) 새로 만든다: 목업 error.html 40줄 표기와 같은 꼴 `E-<YYYYMMDD(UTC)>-<16진 대문자 8자리>`.
 * Fastify genReqId 한 곳에서 정한다(adapterOptions — trust-proxy.ts). requestIdHeader는 끄고 여기서만 헤더를 읽는다(검사 없이 받지 않게).
 */
export const REQUEST_ID_HEADER = 'x-request-id';
export const REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function newRequestId(now: Date = new Date()): string {
  const d = now.toISOString().slice(0, 10).replace(/-/g, '');
  return `E-${d}-${randomBytes(4).toString('hex').toUpperCase()}`;
}

/** 받은 헤더 값 → 쓸 요청 ID */
export function requestIdOf(header: string | string[] | undefined): string {
  return typeof header === 'string' && REQUEST_ID.test(header) ? header : newRequestId();
}

/** Fastify genReqId */
export const genReqId = (req: { headers: Record<string, string | string[] | undefined> }): string => requestIdOf(req.headers[REQUEST_ID_HEADER]);
