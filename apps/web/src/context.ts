// 앱 전역 문맥 — API 클라이언트(@neodb/api-client만 쓴다) · 오늘 날짜(기관 기준) · 로그인한 나
import { createContext, useContext } from 'react';
import type { ApiClient, Me } from '@neodb/api-client';

export const ApiContext = createContext<ApiClient | null>(null);
/** 공용 오늘 — 권한 · 계정 사용 기한 · 그 밖의 날짜 판정(브라우저 시간대 날짜, 서버 세션 판정과 같은 쪽). 결재 머문 일 · 기한에는 쓰지 않는다 */
export const TodayContext = createContext<() => string>(() => localToday());
/** 결재 날짜 — 머문 일 · 기한(SLA) · 기관 집계 계산 전용(KST, TP4107-R05) */
export const ApprTodayContext = createContext<() => string>(() => orgToday());
export const MeContext = createContext<Me | null>(null);

export function useApi(): ApiClient {
  const api = useContext(ApiContext);
  if (!api) throw new Error('ApiContext가 없습니다 — AppProviders 안에서 쓰세요');
  return api;
}

export const useToday = (): string => useContext(TodayContext)();
/** 결재 머문 일 · 기한 · 기관 집계에만 — 권한 · 사용 기한 판정은 useToday */
export const useApprToday = (): string => useContext(ApprTodayContext)();
/** 기관 오늘(KST) — 사업 종료일 D-n처럼 기관 날짜로 세는 표시(F-1536 · TP5004-01). 결재 날짜와 같은 기준(ApprTodayContext)을 쓴다 */
export const useOrgToday = (): string => useContext(ApprTodayContext)();

/** 세션 확인(SessionGate)을 지난 화면에서만 쓴다 */
export function useMeData(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error('MeContext가 없습니다 — SessionGate 안에서 쓰세요');
  return me;
}

/** 결재 기준 오늘(YYYY-MM-DD) — 한국 시간(KST, 서머타임 없음). 결재 집계(rules appr-stats)와 같은 날짜 경계(F-1400). 머문 일 · 기한 계산에만 쓴다(TP4107-R05) */
export function orgToday(d = new Date()): string {
  return new Date(d.getTime() + 9 * 36e5).toISOString().slice(0, 10);
}

/** 이 브라우저 시간대 기준 오늘(YYYY-MM-DD) */
export function localToday(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
