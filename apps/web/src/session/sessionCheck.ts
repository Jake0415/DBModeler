/**
 * 세션 확인 상태(SessionGate가 준다) — 확인 중인지 · 마지막으로 확인을 마친 들어옴 번호.
 * 시스템 바꾸기 메뉴(ModelTree)가 확인 중에는 목록 요청을 보류하고, 확인을 마칠 때마다 그 세션으로 새로 받는 데 쓴다(TP2407f-R1-01 · D-054).
 * SessionGate 밖(시험 · 셸만 그린 곳)은 확인을 마친 상태로 본다.
 */
import { createContext, useContext } from 'react';

export interface SessionCheck {
  checking: boolean;
  /** 확인을 마친 들어옴 번호 — 바뀌면 그 뒤 세션으로 새로 확인한 것 */
  epoch: number;
}

export const SessionCheckContext = createContext<SessionCheck>({ checking: false, epoch: 0 });

export const useSessionCheck = (): SessionCheck => useContext(SessionCheckContext);
