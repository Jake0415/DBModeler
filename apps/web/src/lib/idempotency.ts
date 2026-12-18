/**
 * Idempotency-Key 재사용(F-318 · docs/arch/05-api-contract.md 31줄) — 결과가 불명확한 동안(네트워크 오류 · 시간 초과 · 5xx)
 * 같은 제출을 다시 보내면 같은 키 · 같은 본문, 본문이 바뀌거나 결과가 확정(성공 · 4xx)된 뒤에만 새 키.
 * 순수 함수(idemKeyFor · idemOutcome · idemSettle) + 화면용 훅(useIdempotency) — 사전 신청 · 영역 생성 · 시스템 등록이 같은 것을 쓴다.
 */
import { useCallback, useRef } from 'react';
import { identityEpochNow } from '../session/sessionIdentity';

/**
 * 지금 쓰고 있는 키와 그 키로 보낸 본문 서명 · 키를 만든 계정 정체 epoch — 결과가 확정되면 null.
 * 계정 정체가 바뀌면(D-056 applyIdentity — epoch 오름) 보관한 키는 쓰지 않는다: 새 계정이 앞 계정의 키를 다시 보내지 않게(TP3003-03).
 */
export type IdemState = { key: string; sig: string; epoch: number } | null;
export type IdemOutcome = 'done' | 'unclear';

export const newIdemKey = (): string => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k${Date.now()}${Math.random()}`);

/** 이번 제출의 키 — 결과가 불명확했던 같은 본문(같은 계정 정체)이면 그 키, 아니면 새 키 */
export function idemKeyFor(state: IdemState, sig: string, gen: () => string = newIdemKey): { state: IdemState; key: string } {
  const epoch = identityEpochNow();
  if (state && state.sig === sig && state.epoch === epoch) return { state, key: state.key };
  const key = gen();
  return { state: { key, sig, epoch }, key };
}

/** 판정에 쓰는 응답 — api-client ApiResult가 그대로 맞는다 */
export type IdemReply = { ok: boolean; status: number; error?: { code: string; detail?: unknown } };

/** 같은 키의 앞 요청을 서버가 아직 처리 중(409 CONFLICT_DUPLICATE · idempotency_in_progress) */
export const idemInProgress = (r: IdemReply): boolean =>
  r.status === 409 && r.error?.code === 'CONFLICT_DUPLICATE' && (r.error.detail as { reason?: unknown } | undefined)?.reason === 'idempotency_in_progress';

/** 응답 → 결과 확정 여부. status 0 = 네트워크 실패(api-client), 5xx = 서버가 처리했는지 모름, 처리 중 409 = 아직 끝나지 않음 */
export function idemOutcome(r: IdemReply): IdemOutcome {
  if (r.ok) return 'done';
  return r.status === 0 || r.status >= 500 || idemInProgress(r) ? 'unclear' : 'done';
}

/** 결과를 받은 뒤 — 불명확하면 키를 그대로 들고 있고, 확정이면 버린다 */
export function idemSettle(state: IdemState, outcome: IdemOutcome): IdemState {
  return outcome === 'unclear' ? state : null;
}

/**
 * 화면용 — key(본문 서명)로 키를 받고, 응답을 settle에 넘긴다.
 * settle에 그 요청의 키를 주면 지금 든 키와 같을 때만 반영한다(F-1165 — 앞 키의 늦은 응답이 그 뒤에 만든 새 키를 지우지 않게)
 */
export function useIdempotency(): { key: (sig: string) => string; settle: (r: IdemReply, sentKey?: string) => void } {
  const st = useRef<IdemState>(null);
  const key = useCallback((sig: string) => {
    const r = idemKeyFor(st.current, sig);
    st.current = r.state;
    return r.key;
  }, []);
  const settle = useCallback((r: IdemReply, sentKey?: string) => {
    // 계정 정체가 바뀐 뒤 도착한 앞 계정 요청의 응답은 키를 되살리지 않는다 — 버리기만 한다(TP3003-03)
    const cur = st.current;
    if (sentKey !== undefined && cur?.key !== sentKey) return;
    st.current = cur && cur.epoch !== identityEpochNow() ? null : idemSettle(cur, idemOutcome(r));
  }, []);
  return { key, settle };
}
