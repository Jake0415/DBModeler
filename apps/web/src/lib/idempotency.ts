/**
 * Idempotency-Key 재사용(F-318 · docs/arch/05-api-contract.md 31줄) — 결과가 불명확한 동안(네트워크 오류 · 시간 초과 · 5xx)
 * 같은 제출을 다시 보내면 같은 키 · 같은 본문, 본문이 바뀌거나 결과가 확정(성공 · 4xx)된 뒤에만 새 키.
 * 순수 함수(idemKeyFor · idemOutcome · idemSettle) + 화면용 훅(useIdempotency) — 사전 신청 · 영역 생성 · 시스템 등록이 같은 것을 쓴다.
 */
import { useCallback, useRef } from 'react';

/** 지금 쓰고 있는 키와 그 키로 보낸 본문 서명 — 결과가 확정되면 null */
export type IdemState = { key: string; sig: string } | null;
export type IdemOutcome = 'done' | 'unclear';

export const newIdemKey = (): string => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k${Date.now()}${Math.random()}`);

/** 이번 제출의 키 — 결과가 불명확했던 같은 본문이면 그 키, 아니면 새 키 */
export function idemKeyFor(state: IdemState, sig: string, gen: () => string = newIdemKey): { state: IdemState; key: string } {
  if (state && state.sig === sig) return { state, key: state.key };
  const key = gen();
  return { state: { key, sig }, key };
}

/** 응답 → 결과 확정 여부. status 0 = 네트워크 실패(api-client), 5xx = 서버가 처리했는지 모름 */
export function idemOutcome(r: { ok: boolean; status: number }): IdemOutcome {
  if (r.ok) return 'done';
  return r.status === 0 || r.status >= 500 ? 'unclear' : 'done';
}

/** 결과를 받은 뒤 — 불명확하면 키를 그대로 들고 있고, 확정이면 버린다 */
export function idemSettle(state: IdemState, outcome: IdemOutcome): IdemState {
  return outcome === 'unclear' ? state : null;
}

/** 화면용 — key(본문 서명)로 키를 받고, 응답을 settle에 넘긴다 */
export function useIdempotency(): { key: (sig: string) => string; settle: (r: { ok: boolean; status: number }) => void } {
  const st = useRef<IdemState>(null);
  const key = useCallback((sig: string) => {
    const r = idemKeyFor(st.current, sig);
    st.current = r.state;
    return r.key;
  }, []);
  const settle = useCallback((r: { ok: boolean; status: number }) => {
    st.current = idemSettle(st.current, idemOutcome(r));
  }, []);
  return { key, settle };
}
