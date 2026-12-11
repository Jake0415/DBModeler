/**
 * Idempotency-Key 재사용(F-318 · docs/arch/05-api-contract.md 31줄) — 결과가 불명확한 동안(네트워크 오류 · 시간 초과 · 5xx · 서버가 같은 키를 처리 중인 409)
 * 같은 제출을 다시 보내면 같은 키 · 같은 본문, 본문이 바뀌거나 결과가 확정(성공 · 그 밖의 4xx)된 뒤에만 새 키.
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

/** 판정에 쓰는 응답 칸 — 실패면 error까지 넘긴다(처리 중 409를 가린다) */
export interface IdemResult {
  ok: boolean;
  status: number;
  error?: { code?: string; detail?: unknown };
}

/** 앞 요청을 서버가 아직 처리 중(409) — 결과가 확정되지 않았다 */
export const idemInProgress = (r: Omit<IdemResult, 'ok'>): boolean =>
  r.status === 409 && r.error?.code === 'CONFLICT_DUPLICATE' && (r.error.detail as { reason?: unknown } | null | undefined)?.reason === 'idempotency_in_progress';

/** 응답 → 결과 확정 여부. status 0 = 네트워크 실패(api-client), 5xx = 서버가 처리했는지 모름, 같은 키를 처리 중인 409 = 아직 모름 */
export function idemOutcome(r: IdemResult): IdemOutcome {
  if (r.ok) return 'done';
  return r.status === 0 || r.status >= 500 || idemInProgress(r) ? 'unclear' : 'done';
}

/** 결과를 받은 뒤 — 불명확하면 키를 그대로 들고 있고, 확정이면 버린다 */
export function idemSettle(state: IdemState, outcome: IdemOutcome): IdemState {
  return outcome === 'unclear' ? state : null;
}

/** 화면용 — key(본문 서명)로 키를 받고, 응답을 settle에 넘긴다 */
export function useIdempotency(): { key: (sig: string) => string; settle: (r: IdemResult) => void } {
  const st = useRef<IdemState>(null);
  const key = useCallback((sig: string) => {
    const r = idemKeyFor(st.current, sig);
    st.current = r.state;
    return r.key;
  }, []);
  const settle = useCallback((r: IdemResult) => {
    // 계정 정체가 바뀐 뒤 도착한 앞 계정 요청의 응답은 키를 되살리지 않는다 — 버리기만 한다(TP3003-03)
    const cur = st.current;
    st.current = cur && cur.epoch !== identityEpochNow() ? null : idemSettle(cur, idemOutcome(r));
  }, []);
  return { key, settle };
}
