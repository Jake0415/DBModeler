// 고정 · 해제 경로(T-P2-602c) — 내부 RPC 서버(rpc/server.ts, 403b)에 POST COLLAB_RPC_PATHS.freeze · unfreeze를 더한다.
// 비밀 · 405 · 404 · 413 · JSON 아님은 RPC 서버가 먼저 거른다. 여기서는 형식(400) · 종료 중(503) · 처리(200 — 거부도 200 { ok: false, reason }) · 내부 오류(500).
// 사람 권한 판정은 하지 않는다(API가 model.submit을 이미 판정 — 계약 collab-rpc.ts). X-Request-Id는 로그에 남긴다(비밀 값은 남기지 않음).
import {
  COLLAB_RPC_BODY_MAX_BYTES, COLLAB_RPC_HTTP, COLLAB_RPC_PATHS, parseModelFreezeRequest, parseModelUnfreezeRequest,
} from '@neodb/domain';
import type { RpcReply, RpcRoute } from '../rpc/server.js';
import type { FreezeService } from './service.js';

function route<Q extends { areaId: string; ver: number; key: string }>(
  path: string, label: string, parse: (b: unknown) => Q | null, run: (q: Q) => Promise<{ ok: boolean; reason?: string; seq?: number }>,
  isShuttingDown: () => boolean, log: (m: string) => void,
): RpcRoute {
  return {
    match: (p) => (p === path ? {} : null),
    maxBytes: COLLAB_RPC_BODY_MAX_BYTES,
    async handle({ body, requestId }): Promise<RpcReply> {
      const q = parse(body);
      if (!q) return { status: COLLAB_RPC_HTTP.badRequest, body: { code: 'bad_request', message: '요청 형식이 계약과 다릅니다' } };
      if (isShuttingDown()) return { status: COLLAB_RPC_HTTP.unavailable, body: { code: 'unavailable', message: 'collab 종료 중' } };
      const tag = `[collab] ${label} ${q.areaId}:${q.ver} key ${q.key}${requestId ? ` (${requestId})` : ''}`;
      try {
        const r = await run(q);
        log(`${tag} → ${r.ok ? `순번 ${r.seq}` : `거부 ${r.reason}`}`);
        return { status: COLLAB_RPC_HTTP.ok, body: r };
      } catch (e) {
        log(`${tag} → 실패: ${(e as Error).message}`);
        return { status: COLLAB_RPC_HTTP.internal, body: { code: 'unavailable', message: 'collab 처리 실패 — 다시 시도' } };
      }
    },
  };
}

export function freezeRoutes(svc: FreezeService, isShuttingDown: () => boolean, log: (m: string) => void): RpcRoute[] {
  return [
    route(COLLAB_RPC_PATHS.freeze, '고정', parseModelFreezeRequest, (q) => svc.freeze(q), isShuttingDown, log),
    route(COLLAB_RPC_PATHS.unfreeze, '고정 해제', parseModelUnfreezeRequest, (q) => svc.unfreeze(q), isShuttingDown, log),
  ];
}
