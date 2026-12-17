// 이동 요청 하나(D-161 — api 포트 MODEL_MOVE_PORT) → 두 문서 반영(T-P5-103 · ERD-06). 경로 POST {COLLAB_RPC_PREFIX}/moves.
// 순서: ① move_out(원본 — baseSeq 엄격 · 커밋 뒤 두 문서 막기) → ② move_in(대상 · 참조 반영 · 결과 감사 함께 커밋 뒤 막기 풂).
// ②가 실패하면 ③ move_revert(원본 — 그 grp만 되살림 · 막기 풂 · 시스템 복구라 빼기 뒤 권한 회수 · 판 고정에도 · 503이면 몇 번 더)를 하고 ②의 실패를 돌려준다(reverted: true). ③이 stale이면(②가 실은 커밋됨 —
// 결과 불명 뒤) ②를 같은 키로 다시 보내 재응답을 받는다. 각 단계는 같은 공통 흐름(runBatch — 실행자 · 버전 재검사 · 한 DB 트랜잭션 · 멱등 · 감사)을 지난다.
// D-163: API가 보낸 move: 접두의 키에 단계 접미사를 붙인다. 이전 내부 호출의 키는 기존 저장 기록과 같은 방식으로 찾는다.
import { createHash } from 'node:crypto';
import { COLLAB_RPC_PREFIX } from '@neodb/domain';
import {
  BATCH_HTTP, MOVE_REQUEST_KEY_PREFIX, moveRequestKey, movePath, parseBatchReply, parseMoveRequest,
  type BatchReply, type BatchRequest, type MoveFailure, type MoveInPayload, type MoveOutPayload, type MoveReply, type MoveRequest, type MoveRevertPayload,
} from '@neodb/model-doc';
import type { RpcReply, RpcRoute } from '../rpc/server.js';
import { REVERT_TRIES } from './move-recover.js';
import { runBatch, type BatchDeps } from './run.js';

export const moveKeyFor = (requestKey: string): string => requestKey.startsWith(MOVE_REQUEST_KEY_PREFIX)
  ? requestKey.slice(MOVE_REQUEST_KEY_PREFIX.length)
  : createHash('sha256').update(requestKey).digest('hex').slice(0, 32);

/**
 * (수정 1 TP5103-02) 이동 요청 본문 지문 — from{areaId · ver · baseSeq} · to{areaId · ver} · entityId · 실행자 id(sha256 hex 64자).
 * 두 단계 payload.fp로 보내 change_batches.file_hash에 남고, 같은 키 재요청의 지문이 다르면 409 stale(request_key_reused).
 */
export function moveFingerprint(m: Pick<MoveRequest, 'from' | 'to' | 'entityId' | 'actor'>): string {
  const canon = JSON.stringify([m.from.areaId, m.from.ver, m.from.baseSeq, m.to.areaId, m.to.ver, m.entityId, m.actor.id]);
  return createHash('sha256').update(canon).digest('hex');
}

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
  const fp = moveFingerprint(m);
  const rec = deps.moveRecovery;
  let end: (() => void) | undefined;
  try {
    end = await rec?.begin(key);
  } catch (e) {
    // (TP6301-03) 같은 이동 키를 다른 인스턴스가 처리 중(이동 키 DB 잠금을 묶음 기한 안에 못 잡음) · 잠금 조회 실패 — 아무것도 하지 않고 다시 시도
    deps.log(`[collab] 이동 ${key} — ${(e as Error).message}`);
    return { status: BATCH_HTTP.unavailable, body: { code: 'unavailable', message: '같은 이동이 아직 진행 중입니다 — 잠시 뒤 다시 시도', step: 'out', reverted: false } };
  }
  // (TP6301-RR1-01) 이 이동의 묶음은 커밋 직전에 이동 키 잠금을 아직 쥐었는지 본다 — 잃었으면 커밋하지 않는다
  const guard = rec?.guard?.bind(rec);
  const d: BatchDeps = guard ? { ...deps, leaseGuard: (tx) => guard(tx, key) } : deps;
  try {
    return await moveSteps(d, m, key, fp, requestId, run);
  } finally {
    end?.();
  }
}

async function moveSteps(deps: BatchDeps, m: MoveRequest, key: string, fp: string, requestId: string | null, run: Step): Promise<RpcReply> {
  const rec = deps.moveRecovery;
  if (rec) {
    // 같은 요청이면 권한과 무관하게 원본부터 복구한다. 넣기가 이미 커밋된 경우만 정상 재응답 경로를 탄다.
    let p;
    try {
      p = await rec.pending(key);
    } catch (e) {
      deps.log(`[collab] 이동 ${key} — 미완료 복구 조회 실패: ${(e as Error).message}`);
      return { status: BATCH_HTTP.unavailable, body: { code: 'unavailable', message: '이동 상태를 확인할 수 없습니다 — 다시 시도', step: 'out', reverted: false } };
    }
    if (p && p.areaId === m.from.areaId && p.ver === m.from.ver && p.by === m.actor.id && p.fp === fp) {
      // (F-1616) 처음 실패가 남지 않았고 빼기 뒤 나이(COLLAB_MOVE_RECOVER_AGE_MS — DB 시계)가 덜 찼으면 다른 인스턴스가 아직 넣기 · 되돌리기를 하는 중일 수 있다.
      // 여기서 되돌리면 그 이동을 취소하게 되므로 막기만 걸고 503(다시 시도) — 나이가 차면 이 재요청 · 주기 처리가 이어서 복구한다.
      if (!p.revertBatchId && !p.failure && p.aged === false) {
        await rec.hold?.(p);
        return { status: BATCH_HTTP.unavailable, body: { code: 'unavailable', message: '이전 이동이 아직 진행 중일 수 있습니다 — 잠시 뒤 다시 시도', step: 'in', reverted: false } };
      }
      const verdict = await rec.judge(m.from.areaId, m.actor).catch(() => 'unavailable' as const);
      const r = p.revertBatchId ? 'recovered' : await rec.recover(p);
      if (r !== 'resolved') {
        // (F-1628) 대체 응답: 처음 실패 응답이 남지 않은 미완료 기록(그 실패를 적는 감사도 DB 503으로 못 남겼고 이 프로세스 메모리에도 없음 — 예: 재시작)은
        // 503 unavailable '이전 이동이 완료되지 않았습니다' + step in + reverted(이번 복구 결과)로 답한다. api는 다른 503과 같이 ‘다시 시도’로 보이며,
        // reverted true면 원본은 이미 되살아났으므로 같은 키 재요청이 아니라 새 이동으로 다시 해야 한다. 실행자 재판정이 거부면 그 코드(403 revoked · forbidden)가 앞선다.
        let failure = p.failure ?? { status: BATCH_HTTP.unavailable, body: { code: 'unavailable', message: '이전 이동이 완료되지 않았습니다' } };
        if (verdict && (failure.body as MoveFailure | undefined)?.code !== verdict) {
          failure = { status: BATCH_HTTP[verdict], body: { code: verdict } };
        }
        return failOf(failure, { step: 'in', reverted: r === 'recovered' });
      }
    }
  }
  const outP: MoveOutPayload = { moveKey: key, entityId: m.entityId, target: { areaId: m.to.areaId, ver: m.to.ver }, fp };
  const out = await run(deps, m.from.areaId, m.from.ver, stepReq(m, 'move_out', m.from.baseSeq, outP, 'source'), requestId);
  if (out.status !== 200) return failOf(out, { step: 'out', reverted: false });
  const outR = parseBatchReply(out.body)!;
  const inP: MoveInPayload = { moveKey: key, entityId: m.entityId, source: { areaId: m.from.areaId, ver: m.from.ver }, outBatchId: outR.changeBatchId, fp };
  const sendIn = () => run(deps, m.to.areaId, m.to.ver, stepReq(m, 'move_in', 0, inP, 'target'), requestId);
  let inn = await sendIn();
  if (inn.status !== 200) {
    const rvP: MoveRevertPayload = { moveKey: key, entityId: m.entityId, outBatchId: outR.changeBatchId };
    // 되돌리기는 시스템 복구(실행자 · 판 고정을 보지 않음 — kinds/move.ts) · 잠시 실패(503)면 다시 시도
    const revertReq = stepReq(m, 'move_revert', 0, rvP, 'source');
    revertReq.audit.after = { ...revertReq.audit.after, moveFailure: inn };
    let rv = await run(deps, m.from.areaId, m.from.ver, revertReq, requestId);
    for (let i = 1; i < REVERT_TRIES && rv.status === BATCH_HTTP.unavailable; i++) {
      rv = await run(deps, m.from.areaId, m.from.ver, revertReq, requestId);
    }
    if (rv.status === 200) { deps.log(`[collab] 이동 ${key} — 대상 실패(${inn.status}) → 원본 되돌림`); return failOf(inn, { step: 'in', reverted: true }); }
    // 되돌리기가 stale = 대상 넣기가 이미 커밋됐다(결과 불명 뒤) — 같은 키로 재응답을 받는다
    if (rv.status === BATCH_HTTP.stale) inn = await sendIn();
    if (inn.status !== 200) {
      // (수정 2 TP5103-01) 미완료 복구로 남는다(빼기 행이 근거) — 막기를 기한 없이 붙들고, 같은 키 재요청 · 주기 처리 · 문서 열기가 이어서 되살린다
      rec?.keep(key);
      await rec?.rememberFailure(key, outR.changeBatchId, m.actor, inn);
      deps.log(`[collab] 이동 ${key} — 대상 실패 · 원본 되돌리기 실패(${rv.status}) → 미완료 복구로 남김(이어서 처리)`);
      return failOf(inn, { step: 'in', reverted: false });
    }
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
