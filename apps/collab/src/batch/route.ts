// 묶음 적용 경로(T-P2-403b) — 내부 RPC 서버에 POST {COLLAB_RPC_PREFIX}/areas/{areaId}/versions/{ver}/batches 를 더한다.
// 본문 상한 = COLLAB_MAX_BATCH_BYTES(기본 32 MiB — 서버 묶음은 사용자 갱신 1 MiB · 빈도 상한을 적용하지 않는다).
import { COLLAB_RPC_PREFIX } from '@neodb/domain';
import { parseBatchPath } from '@neodb/model-doc';
import type { RpcRoute } from '../rpc/server.js';
import { runBatch, type BatchDeps } from './run.js';

export function batchRoute(deps: BatchDeps): RpcRoute {
  return {
    match: (path) => parseBatchPath(COLLAB_RPC_PREFIX, path),
    maxBytes: deps.cfg.maxBatchBytes,
    handle: ({ params, body, requestId }) => runBatch(deps, params.areaId as string, params.ver as number, body, requestId),
  };
}
