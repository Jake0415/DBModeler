import { ERRORS, collabRpcErrorOf, type ModelCheckBlockedDetail, type ModelFreezeResult, type ModelSubmitResult, type ModelUnfreezeReason } from '@neodb/domain';
import { AppError, fail } from '../common/errors.js';
import { CollabRpcError } from './collab-rpc.client.js';

/**
 * 확정 신청 순서(T-P2-602 — 계약 modelVersionsSubmit 설명 · 설계 §13.1 270 ~ 273줄 · D-040) — 단계 함수만 받는 순수 상태 머신.
 * 단계: ① pre 미리 검사(트랜잭션 밖 읽기) → ② freeze collab RPC → ③ record 짧은 트랜잭션(고정 칸 + NOTIFY frozen)
 *   → ④ 고정 순번 확인(expectedSeq) · build(고정 순번 문서 → 사본 · 해시) · 해시 대조 → ⑤ check 재검사(modelCheck) → ⑥ commit 커밋 트랜잭션.
 * 규칙:
 *  - 트랜잭션을 연 채 RPC를 부르지 않는다(F-422): freeze · unfreeze는 단계 함수 밖(이 함수)에서만, record · release · commit은 각자 짧은 트랜잭션.
 *  - ③ 뒤 실패는 정확히 한 번 release(DB 고정 칸 비움 + NOTIFY unfrozen + 감사) → unfreeze(같은 이유) 순서. DB가 근거(D-040 ①)라 DB를 먼저 비운다.
 *  - ② 전송 실패(시간 초과 · 연결 · 모양)는 collab에서 고정이 걸렸을 수 있어 unfreeze(cancelled)를 한 번 보내고 503. 거부(frozen_other_key · not_edit · not_found)는 고정이 없으니 해제 없이 409 · 404.
 *  - ③ 실패(그사이 상태가 바뀜 · 다른 키가 칸을 차지 · 기록 트랜잭션 오류)도 release(cancelled) → unfreeze(cancelled) — 이어받기(F-548)가 ② 앞에서 칸을 이미
 *    이 시도 키로 바꿔 두었을 수 있다(TP2602-R3-01). release는 조건부(freeze_key = 내 키)라 칸이 비었으면 비울 것이 없고, 다른 시도 것('taken')이면 unfreeze도 보내지 않는다.
 * 이유 표: 고정 순번 > expectedSeq → cancelled · 해시 불일치 · 문서 읽기 실패 · 커밋 실패 → commit_failed · 막음 > 0 · 표준 판정 못 함 → check_failed.
 */

export interface SubmitPre { expectedSeq: number }
export interface SubmitBuilt { hash: string }
export interface SubmitCheck { detail: ModelCheckBlockedDetail; stdJudged: boolean }

export interface SubmitSteps<P extends SubmitPre, B extends SubmitBuilt, C extends SubmitCheck> {
  pre(): Promise<P>;
  freeze(pre: P): Promise<ModelFreezeResult>;
  /**
   * collab 거부(refused)를 다시 판정 — AppError를 돌려주면 그것을 던지고, null이면 기본 변환(freezeError). 거부는 고정이 없어 unfreeze를 보내지 않는다.
   * 예: not_edit인데 그사이 앞 신청이 커밋했으면 CONFLICT_DUPLICATE(TPG6F10-03)
   */
  refused?(pre: P, e: CollabRpcError): Promise<AppError | null>;
  /** 고정 칸 기록 — 던지면 이 트랜잭션은 칸을 쓰지 않았다(이어받기로 미리 바꾼 칸은 남을 수 있어 runSubmit이 release한다) */
  record(pre: P, f: ModelFreezeResult): Promise<void>;
  build(pre: P, f: ModelFreezeResult): Promise<B>;
  check(pre: P, f: ModelFreezeResult, built: B): Promise<C>;
  commit(pre: P, f: ModelFreezeResult, built: B, chk: C): Promise<ModelSubmitResult>;
  /**
   * DB 고정 칸 비움 · 감사 — 던지지 않는다(실패는 기록만, 만료 정리가 마지막 방어).
   * 'taken' = 칸이 다른 신청 시도 것(같은 키 재시도가 이어받음 — TP2602-R1-01 · F-548): collab unfreeze를 보내지 않는다(이어받은 고정을 풀지 않게)
   */
  release(pre: P, reason: ModelUnfreezeReason, err: unknown): Promise<void | 'taken'>;
  /** collab 고정 해제 — 던지지 않는다 */
  unfreeze(pre: P, reason: ModelUnfreezeReason): Promise<void>;
}

/** 해시 불일치 · 문서 재구성 실패 — 사용자에게는 일시 오류(500) */
export const hashMismatch = () => fail('SERVER_INTERNAL');
/** 막음이 남음 — 422 detail = ModelCheckBlockedDetail 그대로(sync 항목 포함) */
export const checkBlocked = (detail: ModelCheckBlockedDetail) => fail('VALIDATION_MODEL_CHECK', { count: detail.block }, { detail });
/** 표준 판정을 못 함(사전을 읽지 못함) — 판정 없이 통과시키지 않는다(계약: 503) */
export const stdUnjudged = () => new AppError(ERRORS.SERVER_UNAVAILABLE.status, 'SERVER_UNAVAILABLE', '확정 신청하지 않았습니다. 사전을 읽지 못해 표준 판정을 하지 못했습니다. 잠시 후 다시 신청하세요', undefined, { reason: 'std_unjudged' });
/** collab에 닿지 못함(시간 초과 · 연결 실패 · 비밀 · 응답 모양) — 503(domain 기본 문구는 ‘DB에 연결하지 못했습니다’라 원인을 바꿔 적는다) */
export const collabUnavailable = () => new AppError(ERRORS.SERVER_UNAVAILABLE.status, 'SERVER_UNAVAILABLE', '확정 신청하지 않았습니다. 공동 편집 서버에 연결하지 못했습니다. 잠시 후 다시 신청하세요', undefined, { reason: 'collab_unavailable' });

/** freeze RPC 실패 → API 오류(collabRpcErrorOf) */
export function freezeError(e: CollabRpcError): AppError {
  const code = collabRpcErrorOf(e.outcome);
  if (code === 'CONFLICT_STATE') return fail(code, { action: '확정 신청' }, { detail: { reason: 'not_edit' } });
  if (code === 'CONFLICT_FROZEN') return fail(code, undefined, { detail: { reason: 'frozen_other_key' } });
  return code === 'SERVER_UNAVAILABLE' ? collabUnavailable() : fail(code);
}

export async function runSubmit<P extends SubmitPre, B extends SubmitBuilt, C extends SubmitCheck>(s: SubmitSteps<P, B, C>): Promise<ModelSubmitResult> {
  const pre = await s.pre();
  let f: ModelFreezeResult;
  try {
    f = await s.freeze(pre);
  } catch (e) {
    if (e instanceof CollabRpcError) {
      if (e.outcome.kind !== 'refused') await s.unfreeze(pre, 'cancelled');
      else if (s.refused) {
        const mapped = await s.refused(pre, e);
        if (mapped) throw mapped;
      }
      throw freezeError(e);
    }
    await s.unfreeze(pre, 'cancelled');
    throw e;
  }
  const abort = async (reason: ModelUnfreezeReason, err: unknown): Promise<never> => {
    if ((await s.release(pre, reason, err)) !== 'taken') await s.unfreeze(pre, reason);
    throw err;
  };
  try {
    await s.record(pre, f);
  } catch (e) {
    // 이어받은 칸(이 시도 키)이 남지 않게 — 어떤 실패에서도 이 시도가 가진 DB 칸을 조건부로 비운다(D-040 ① · TP2602-R3-01)
    return abort('cancelled', e);
  }
  if (f.seq > pre.expectedSeq) return abort('cancelled', fail('CONFLICT_STALE_REVISION', undefined, { detail: { frozenSeq: f.seq } }));
  let built: B;
  try {
    built = await s.build(pre, f);
  } catch (e) {
    return abort('commit_failed', e instanceof AppError ? e : hashMismatch());
  }
  if (built.hash !== f.hash) return abort('commit_failed', hashMismatch());
  let chk: C;
  try {
    chk = await s.check(pre, f, built);
  } catch (e) {
    return abort('check_failed', e instanceof AppError ? e : stdUnjudged());
  }
  if (!chk.stdJudged) return abort('check_failed', stdUnjudged());
  if (chk.detail.block > 0) return abort('check_failed', checkBlocked(chk.detail));
  try {
    return await s.commit(pre, f, built, chk);
  } catch (e) {
    return abort('commit_failed', e);
  }
}
