/**
 * 다른 탭의 세션 끝 신호 — 다른 탭이 로그아웃 · 유휴 만료로 세션 표지(idleRules SESSION_KEY)를 지우면, 쿠키를 같이 쓰는 이 탭의 세션도 끝났다.
 * 캐시와 계정 정체 epoch를 함께 버린다(TP6403-RR1-01): 이 탭이 로그인 화면을 거치지 않고 다음 계정으로 돌아와도 앞 계정의 보내기 상태(Pins) ·
 * 늦은 응답이 남지 않게. 열린 화면은 나를 다시 물어 로그인으로 간다(SessionGate).
 * 다른 탭의 새 로그인(표지가 다른 값으로 바뀜)은 여기서 다루지 않는다 — 계정 바뀜은 행위자 확인 · CrossTabWatch(BH-_shell-062)가 맡는다.
 */
import { createContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { SESSION_KEY } from '../shell/idleRules';
import { endSession } from './sessionIdentity';

/** 세션 표지가 있던 것이 지워졌나(다른 탭의 로그아웃 · 만료) */
export const isSessionEndSignal = (e: Pick<StorageEvent, 'key' | 'oldValue' | 'newValue'>): boolean => e.key === SESSION_KEY && !!e.oldValue && !e.newValue;

/** 이 탭에서 직접 로그아웃할 때는 안내 화면으로 이동하므로 다른 탭의 종료 신호만 센다. */
export const SessionEndContext = createContext(0);

export function SessionEndWatch({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [ends, setEnds] = useState(0);
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (!isSessionEndSignal(e)) return;
      endSession(qc);
      setEnds((n) => n + 1);
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, [qc]);
  return <SessionEndContext.Provider value={ends}>{children}</SessionEndContext.Provider>;
}
