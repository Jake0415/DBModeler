// 완전히 지우기 · 물리에 반영 경로(T-P3-013) — 내부 RPC 서버에 POST COLLAB_EDIT_RPC_PATHS를 더한다.
// 200 = 처리 · 거절({ ok: false, reason }) · 400 형식 · 500 audit_failed 감사 실패(전부 되돌림) · 500 unavailable 그 밖의 내부 오류(아무것도 쓰지 않음) · 503 종료 중 · 기한 넘김 · 결과 불명.
import {
  COLLAB_EDIT_RPC_PATHS, COLLAB_PURGE_BODY_MAX_BYTES, COLLAB_RPC_BODY_MAX_BYTES, COLLAB_RPC_HTTP, parseCollabPurgeRequest, parseCollabReflectRequest,
} from '@neodb/domain';
import { statementCanceled } from '../store.js';
import { AuditFailedError } from '../work.js';
import type { RpcReply, RpcRoute } from '../rpc/server.js';
import { purgeTrash } from './purge.js';
import { reflectPhys } from './reflect.js';
import { EditError, type EditDeps } from './run.js';

function route<Q extends { areaId: string; ver: number }>(
  deps: EditDeps, path: string, label: string, maxBytes: number, parse: (b: unknown) => Q | null, run: (q: Q) => Promise<{ ok: boolean; seq?: number; reason?: string }>,
): RpcRoute {
  return {
    match: (p) => (p === path ? {} : null),
    maxBytes,
    async handle({ body, requestId }): Promise<RpcReply> {
      const q = parse(body);
      if (!q) return { status: COLLAB_RPC_HTTP.badRequest, body: { code: 'bad_request', message: '요청 형식이 계약과 다릅니다' } };
      if (deps.isShuttingDown()) return { status: COLLAB_RPC_HTTP.unavailable, body: { code: 'unavailable', message: 'collab 종료 중' } };
      const tag = `[collab] ${label} ${q.areaId}:${q.ver}${requestId ? ` (${requestId})` : ''}`;
      try {
        const r = await run(q);
        deps.log(`${tag} → ${r.ok ? `순번 ${r.seq}` : `거절 ${r.reason}`}`);
        return { status: COLLAB_RPC_HTTP.ok, body: r };
      } catch (e) {
        // 감사 실패 = 커밋 전에 던져 전부 되돌렸다(문장 취소는 기한 넘김으로 본다) — api는 SERVER_AUDIT_FAILED
        if (e instanceof AuditFailedError && !statementCanceled(e.cause)) {
          deps.log(`${tag} → ${e.message}`);
          return { status: COLLAB_RPC_HTTP.internal, body: { code: 'audit_failed', message: '감사를 남기지 못해 되돌렸습니다' } };
        }
        const status = e instanceof EditError ? e.status : statementCanceled(e) || (e instanceof AuditFailedError && statementCanceled(e.cause)) ? COLLAB_RPC_HTTP.unavailable : COLLAB_RPC_HTTP.internal;
        deps.log(`${tag} → 실패 ${status}: ${(e as { detail?: string }).detail ?? (e as Error).message ?? String(e)}`);
        return { status, body: { code: status === 400 ? 'bad_request' : 'unavailable', message: 'collab 처리 실패 — 다시 시도' } };
      }
    },
  };
}

export function editRoutes(deps: EditDeps): RpcRoute[] {
  return [
    route(deps, COLLAB_EDIT_RPC_PATHS.purgeTrash, '완전히 지우기', COLLAB_PURGE_BODY_MAX_BYTES, parseCollabPurgeRequest, (q) => purgeTrash(deps, q)),
    route(deps, COLLAB_EDIT_RPC_PATHS.reflectPhys, '물리에 반영', COLLAB_RPC_BODY_MAX_BYTES, parseCollabReflectRequest, (q) => reflectPhys(deps, q)),
  ];
}
