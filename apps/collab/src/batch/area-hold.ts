// 영역 옮기기 · 복제 작업본 막기 경로(T-P6-303 · D-186 ①) — POST {COLLAB_RPC_PREFIX}/area-docs/holds.
// api가 DB 커밋 전에 그 영역 작업본(복제면 새 영역 v1) 전체 편집을 막고(reject 'moving' — 기존 이동 막기 MoveHolds를 keys ['*']로 재사용),
// 그 area_* 묶음 커밋이 푼다(areaHoldKey). 실패 · 취소면 api가 on false로 푼다. 메모리 막기라 기한(COLLAB_MOVE_HOLD_MS)이 지나면 저절로 풀린다.
import { COLLAB_RPC_PREFIX } from '@neodb/domain';
import { AREA_HOLD_TTL_MS, areaHoldPath, parseAreaHoldRequest } from '@neodb/model-doc';
import type { RpcReply, RpcRoute } from '../rpc/server.js';
import { areaHoldKey } from './kinds/area-doc.js';
import { applyMoveHold, type BatchDeps } from './run.js';

export function runAreaHold(deps: Pick<BatchDeps, 'ctls' | 'moveHolds'>, body: unknown): RpcReply {
  const r = parseAreaHoldRequest(body);
  if (!r) return { status: 400, body: { code: 'bad_request', message: '작업본 막기 요청 형식이 계약(AreaHoldRequest)과 다릅니다' } };
  if (!deps.moveHolds) return { status: 503, body: { code: 'unavailable', message: '막기를 쓸 수 없는 상태' } };
  const key = areaHoldKey(r.key);
  // (수정 1 TP6303-05) 기한 = AREA_HOLD_TTL_MS — api 복구(대기 나이 120초)보다 길게. 같은 키로 다시 걸면 기한을 새로 잡는다(복구가 보내기 전에 다시 건다)
  applyMoveHold(deps, r.on ? { key, docs: r.docs.map((d) => ({ ...d, entity: '*', keys: ['*'] })), ttlMs: AREA_HOLD_TTL_MS } : { key, release: true });
  return { status: 200, body: { held: r.on ? r.docs.length : 0 } };
}

export function areaHoldRoute(deps: Pick<BatchDeps, 'ctls' | 'moveHolds'>): RpcRoute {
  return {
    match: (path) => (path === areaHoldPath(COLLAB_RPC_PREFIX) ? {} : null),
    maxBytes: 16 * 1024,
    handle: async ({ body }) => runAreaHold(deps, body),
  };
}
