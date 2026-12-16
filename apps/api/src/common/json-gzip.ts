import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { FastifyReply } from 'fastify';

const gz = promisify(gzip);
/** 이보다 작은 응답은 압축하지 않는다(압축 비용 > 전송 이득) */
export const GZIP_MIN_BYTES = 64 * 1024;

/** Accept-Encoding이 gzip을 받는가(q=0은 거절) */
export function acceptsGzip(header: string | string[] | undefined): boolean {
  const v = Array.isArray(header) ? header.join(',') : header ?? '';
  return v.split(',').some((p) => {
    const [name, ...params] = p.trim().toLowerCase().split(';').map((x) => x.trim());
    if (name !== 'gzip' && name !== '*') return false;
    const q = params.find((x) => x.startsWith('q='));
    return !q || Number(q.slice(2)) > 0;
  });
}

/**
 * 큰 JSON 응답을 gzip으로(F-1036 — 렌더 입력의 사본 본문은 대형 모델이면 수 MB ~ 10MB대). 본문 JSON은 그대로이고 전송만 줄인다 —
 * 받는 쪽(브라우저 fetch)이 Content-Encoding을 풀어 같은 JSON을 읽는다. gzip을 받지 않거나 작으면 그대로 돌려준다(Nest가 JSON으로 보낸다).
 */
export async function maybeGzipJson<T>(payload: T, acceptEncoding: string | string[] | undefined, reply: FastifyReply): Promise<T | Buffer> {
  void reply.header('Vary', 'Accept-Encoding');
  if (!acceptsGzip(acceptEncoding)) return payload;
  const raw = Buffer.from(JSON.stringify(payload), 'utf8');
  if (raw.length < GZIP_MIN_BYTES) return payload;
  const body = await gz(raw);
  void reply.header('Content-Type', 'application/json; charset=utf-8').header('Content-Encoding', 'gzip');
  return body;
}
