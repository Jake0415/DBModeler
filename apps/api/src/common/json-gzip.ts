import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { FastifyReply } from 'fastify';
import { fail } from './errors.js';

const gz = promisify(gzip);
/** 이보다 작은 응답은 압축하지 않는다(압축 비용 > 전송 이득) */
export const GZIP_MIN_BYTES = 64 * 1024;

/**
 * 압축 전(직렬화한 JSON) 크기 상한(F-1747) — 대형 모델 사본(수 MB ~ 10MB대)의 몇 배. 넘으면 직렬화 · 압축 결과를 보내지 않고 500(detail reason response_too_large).
 * 렌더 입력은 일회 토큰이라(이미 소비) 다시 불러도 409 consumed — 같은 사본이면 다시 해도 넘으므로 산출물은 실패로 끝난다(worker가 실패로 기록).
 */
export const JSON_MAX_BYTES = 64 * 1024 * 1024;

/**
 * Accept-Encoding이 gzip을 받는가 — RFC 9110 §12.5.3: 명시한 gzip 값이 있으면 그 q가, 없으면 *의 q가 정한다(q=0 · 잘못된 q는 거절).
 * 이름 · 매개변수는 대소문자를 가리지 않고 앞뒤 공백을 무시한다. 여러 줄(배열)은 한 줄로 합친 것과 같다
 */
export function acceptsGzip(header: string | string[] | undefined): boolean {
  const v = Array.isArray(header) ? header.join(',') : header ?? '';
  let gzipQ: number | null = null, anyQ: number | null = null;
  for (const p of v.split(',')) {
    const [name, ...params] = p.trim().toLowerCase().split(';').map((x) => x.trim());
    if (name !== 'gzip' && name !== '*') continue;
    const q = params.find((x) => x.startsWith('q='));
    const n = q ? Number(q.slice(2).trim()) : 1;
    const val = Number.isFinite(n) ? n : 0;
    if (name === 'gzip') gzipQ = Math.max(gzipQ ?? 0, val); else anyQ = Math.max(anyQ ?? 0, val);
  }
  return (gzipQ ?? anyQ ?? 0) > 0;
}

/**
 * 큰 JSON 응답을 gzip으로(F-1036 — 렌더 입력의 사본 본문은 대형 모델이면 수 MB ~ 10MB대). 본문 JSON은 그대로이고 전송만 줄인다 —
 * 받는 쪽(브라우저 fetch)이 Content-Encoding을 풀어 같은 JSON을 읽는다. gzip을 받지 않거나 작으면 그대로 돌려준다(Nest가 JSON으로 보낸다).
 */
export async function maybeGzipJson<T>(payload: T, acceptEncoding: string | string[] | undefined, reply: FastifyReply, maxBytes = JSON_MAX_BYTES): Promise<T | Buffer> {
  void reply.header('Vary', 'Accept-Encoding');
  const raw = Buffer.from(JSON.stringify(payload), 'utf8');
  // F-1747 — 압축 여부와 관계없이 직렬화 크기로 판정(gzip을 받지 않는 호출도 같은 상한)
  if (raw.length > maxBytes) throw fail('SERVER_INTERNAL', undefined, { detail: { reason: 'response_too_large', bytes: raw.length, maxBytes } });
  if (!acceptsGzip(acceptEncoding) || raw.length < GZIP_MIN_BYTES) return payload;
  const body = await gz(raw);
  void reply.header('Content-Type', 'application/json; charset=utf-8').header('Content-Encoding', 'gzip');
  return body;
}
