/**
 * 화면이 실제로 연 시스템(목업 curSys — app.js 984 · 2965 · 3132) — 시스템 홈(주소에 시스템이 없으면 목록 첫 시스템) · ?area=로 연 모델 · DDL · 산출물 · 엑셀 가져오기가
 * 확정한 시스템 코드를 셸에 알리고, 모델 트리의 [시스템 바꾸기]가 그 항목을 지금 시스템(강조 · aria-current)으로 보인다.
 * 셸이 마운트된 동안 마지막 값을 유지한다(목업도 시스템이 없는 화면에서 마지막 시스템을 유지).
 */
import { createContext, useContext, useEffect } from 'react';

export const OpenedSystemContext = createContext<(code: string) => void>(() => {});

/** 화면이 연 시스템을 셸에 알린다 — code가 정해졌을 때만 */
export function useOpenedSystem(code: string | null | undefined): void {
  const set = useContext(OpenedSystemContext);
  useEffect(() => {
    if (code) set(code);
  }, [code, set]);
}
