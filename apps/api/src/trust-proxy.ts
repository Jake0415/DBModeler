import { isIP } from 'node:net';
import { genReqId } from './common/request-id.js';

/**
 * 신뢰 프록시(T-P1-19 — 인프라 03 §17.4): 출처 IP(req.ip — 로그인 시도 제한 · 감사 · 세션)는 neodb-web(nginx)가 넣은
 * X-Forwarded-For만 믿는다. NEODB_TRUST_PROXY = nginx 주소 · CIDR 목록(쉼표). 운영 compose가 neodb-net-app의 neodb-web 고정 주소를 넘긴다.
 * 비어 있으면 아무도 믿지 않는다(false) — 개발 · 시험에서 위조한 X-Forwarded-For가 req.ip가 되지 않는다.
 * 모두 믿기(true · * · /0)와 주소가 아닌 값은 받지 않고 기동을 멈춘다 — 설정 실수가 조용히 ‘모두 믿기’가 되지 않게.
 */
export function parseTrustProxy(raw: string | undefined): false | string[] {
  const items = String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!items.length) return false;
  for (const item of items) {
    const [addr, prefix, ...rest] = item.split('/');
    const kind = isIP(addr ?? '');
    const max = kind === 6 ? 128 : 32;
    const okPrefix = prefix === undefined || (/^\d{1,3}$/.test(prefix) && Number(prefix) >= 1 && Number(prefix) <= max);
    if (!kind || rest.length || !okPrefix) {
      throw new Error(`NEODB_TRUST_PROXY에 쓸 수 없는 값이 있습니다: '${item}' — nginx 주소 또는 CIDR(쉼표로 구분)만 받습니다. 모두 믿기(true · * · /0)는 받지 않습니다`);
    }
  }
  return items;
}

/** Fastify 어댑터 옵션 — 본문 상한 2MB(업로드 경로는 따로 정한다) · 신뢰 프록시는 환경 변수에서 */
export function adapterOptions(env: Record<string, string | undefined>): { trustProxy: false | string[]; bodyLimit: number; requestIdHeader: false; genReqId: typeof genReqId } {
  // 요청 ID는 genReqId 한 곳에서 — 받은 X-Request-Id를 검사해 쓰거나 새로 만든다(common/request-id.ts, T-P1-16f)
  return { trustProxy: parseTrustProxy(env.NEODB_TRUST_PROXY), bodyLimit: 2 * 1024 * 1024, requestIdHeader: false, genReqId };
}
