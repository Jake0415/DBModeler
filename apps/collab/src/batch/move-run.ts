// 이동 요청 하나(D-161 — api 포트 MODEL_MOVE_PORT) → 두 문서 반영(T-P5-103 · ERD-06). 경로 POST {COLLAB_RPC_PREFIX}/moves.
// 순서: ① move_out(원본 — baseSeq 엄격 · 커밋 뒤 두 문서 막기) → ② move_in(대상 — 커밋 뒤 막기 풂).
// ②가 실패하면 ③ move_revert(원본 — 그 grp만 되살림 · 막기 풂)를 하고 ②의 실패를 돌려준다(reverted: true). ③이 stale이면(②가 실은 커밋됨 —
// 결과 불명 뒤) ②를 같은 키로 다시 보내 재응답을 받는다. 각 단계는 같은 공통 흐름(runBatch — 실행자 · 버전 재검사 · 한 DB 트랜잭션 · 멱등 · 감사)을 지난다.
// 멱등: 단계 요청 키 = moveRequestKey(단계, moveKey), moveKey = sha256(api requestKey) 앞 32자 — 같은 요청을 다시 보내면 두 단계 모두 재응답.
import { createHash } from 'node:crypto';
import { COLLAB_RPC_PREFIX } from '@neodb/domain';
import {
  BATCH_HTTP, moveRequestKey, movePath, parseBatchReply, parseMoveRequest,
  type BatchReply, type BatchRequest, type MoveFailure, type MoveInPayload, type MoveOutPayload, type MoveReply, type MoveRequest, type MoveRevertPayload,
} from '@neodb/model-doc';
import type { RpcReply, RpcRoute } from '../rpc/server.js';
import { runBatch, type BatchDeps } from './run.js';

/** api 요청 키 → 단계 묶음의 이동 키(형식 [0-9a-f]{32}) */
export const moveKeyFor = (requestKey: string): string => createHash('sha256').update(requestKey).digest('hex').slice(0, 32);

type Step = typeof runBatch;

function stepReq<P>(m: MoveRequest, kind: 'move_out' | 'move_in' | 'move_revert', baseSeq: number, payload: P, side: 'source' | 'target'): BatchRequest<P> {
  const key = moveKeyFor(m.requestKey);
  return {
    kind, requestKey: moveRequestKey(kind, key), baseSeq, expect: { importBatchId: null, importBatchRev: null },
    actor: m.actor, origin: m.origin,
    audit: { ...m.audit, after: { ...(m.audit.after ?? {}), side, step: kind.slice(5), requestKey: m.requestKey } },
    payload,
  };
}

const failOf = (r: RpcReply, extra: Partial<MoveFailure>): RpcReply => ({ status: r.status, body: { ...((r.body as object | null) ?? { code: 'unavailable' }), ...extra } });

/** 이동 요청 처리 — run = 단계 실행(시험이 가짜로 바꾼다) */
export async function runMove(deps: BatchDeps, body: unknown, requestId: string | null, run: Step = runBatch): Promise<RpcReply> {
  const m = parseMoveRequest(body);
  if (!m) return { status: BATCH_HTTP.bad_request, body: { code: 'bad_request', message: '이동 요청 형식이 계약(D-161 MoveRequest)과 다릅니다' } };
  if (m.from.areaId === m.to.areaId) return { status: BATCH_HTTP.bad_request, body: { code: 'bad_request', message: 'same_area — 같은 업무 영역으로는 옮길 수 없습니다' } };
  const key = moveKeyFor(m.requestKey);
  const outP: MoveOutPayload = { moveKey: key, entityId: m.entityId, target: { areaId: m.to.areaId, ver: m.to.ver } };
  const out = await run(deps, m.from.areaId, m.from.ver, stepReq(m, 'move_out', m.from.baseSeq, outP, 'source'), requestId);
  if (out.status !== 200) return failOf(out, { step: 'out', reverted: false });
  const outR = parseBatchReply(out.body)!;
  const inP: MoveInPayload = { moveKey: key, entityId: m.entityId, source: { areaId: m.from.areaId, ver: m.from.ver }, outBatchId: outR.changeBatchId };
  const sendIn = () => run(deps, m.to.areaId, m.to.ver, stepReq(m, 'move_in', 0, inP, 'target'), requestId);
  let inn = await sendIn();
  if (inn.status !== 200) {
    const rvP: MoveRevertPayload = { moveKey: key, entityId: m.entityId, outBatchId: outR.changeBatchId };
    const rv = await run(deps, m.from.areaId, m.from.ver, stepReq(m, 'move_revert', 0, rvP, 'source'), requestId);
    if (rv.status === 200) { deps.log(`[collab] 이동 ${key} — 대상 실패(${inn.status}) → 원본 되돌림`); return failOf(inn, { step: 'in', reverted: true }); }
    // 되돌리기가 stale = 대상 넣기가 이미 커밋됐다(결과 불명 뒤) — 같은 키로 재응답을 받는다
    if (rv.status === BATCH_HTTP.stale) inn = await sendIn();
    if (inn.status !== 200) { deps.log(`[collab] 이동 ${key} — 대상 실패 · 원본 되돌리기 실패(${rv.status})`); return failOf(inn, { step: 'in', reverted: false }); }
  }
  const inR = parseBatchReply(inn.body) as BatchReply;
  const reply: MoveReply = { entityId: inR.createdIds[0] ?? m.entityId, out: outR, in: inR, replayed: outR.replayed && inR.replayed };
  return { status: 200, body: reply };
}

export function moveRoute(deps: BatchDeps): RpcRoute {
  return {
    match: (path) => (path === movePath(COLLAB_RPC_PREFIX) ? {} : null),
    maxBytes: 64 * 1024,
    handle: ({ body, requestId }) => runMove(deps, body, requestId),
  };
}
