/**
 * 요청 토큰(TP2603-R1-01 · R2-01) — 요청마다 고유 번호. 응답을 반영할 때 ‘이 요청이 아직 지금 요청인가’로 판정한다.
 * 패널 · 창을 닫거나 대상을 바꾸거나 컴포넌트가 사라지면 cancel()로 무효화한다.
 * 토큰은 화면 효과(알림 · 패널/창 닫기 · 안내 띠)만 막는다 — 이미 보낸 쓰기(POST)는 끊지 않는다(R2-01):
 * 서버가 이미 받아 처리 중일 수 있어, 끊고 바로 다시 읽으면 커밋 전 상태를 읽는다. 부르는 쪽은 응답(성공 · 실패)을 받은 뒤 대상 영역 버전 목록을 다시 읽는다.
 */
import { useCallback, useEffect, useRef } from 'react';

export interface RequestTicket {
  /** 아직 지금 요청인가 */
  current(): boolean;
}

export function useRequestToken(): { start(): RequestTicket; cancel(): void } {
  const ref = useRef(0);
  const cancel = useCallback(() => {
    ref.current += 1;
  }, []);
  useEffect(() => cancel, [cancel]);
  const start = useCallback((): RequestTicket => {
    cancel();
    const n = ref.current;
    return { current: () => ref.current === n };
  }, [cancel]);
  return { start, cancel };
}
