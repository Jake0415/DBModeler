/**
 * 요청 토큰(TP2603-R1-01) — 요청마다 고유 번호 + AbortController. 응답을 반영할 때 ‘이 요청이 아직 지금 요청인가’로 판정한다.
 * 패널 · 창을 닫거나 대상을 바꾸거나 컴포넌트가 사라지면 cancel()로 무효화하고 진행 중 요청을 abort한다.
 * 무효화된 요청은 화면 효과(알림 · 닫기)를 내지 않고, 서버에 반영됐을 수 있는 결과는 부르는 쪽이 버전 목록 다시 읽기로만 맞춘다.
 */
import { useCallback, useEffect, useRef } from 'react';

export interface RequestTicket {
  signal: AbortSignal;
  /** 아직 지금 요청인가 */
  current(): boolean;
}

export function useRequestToken(): { start(): RequestTicket; cancel(): void } {
  const ref = useRef<{ n: number; ac: AbortController | null }>({ n: 0, ac: null });
  const cancel = useCallback(() => {
    ref.current.n += 1;
    ref.current.ac?.abort();
    ref.current.ac = null;
  }, []);
  useEffect(() => cancel, [cancel]);
  const start = useCallback((): RequestTicket => {
    cancel();
    const ac = new AbortController();
    ref.current.ac = ac;
    const n = ref.current.n;
    return { signal: ac.signal, current: () => ref.current.n === n };
  }, [cancel]);
  return { start, cancel };
}
