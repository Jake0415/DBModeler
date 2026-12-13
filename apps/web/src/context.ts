// 앱 전역 문맥 — API 클라이언트(@neodb/api-client만 쓴다) · 오늘 날짜(기관 기준) · 로그인한 나
import { createContext, useContext } from 'react';
import type { ApiClient, Me } from '@neodb/api-client';

export const ApiContext = createContext<ApiClient | null>(null);
export const TodayContext = createContext<() => string>(() => orgToday());
export const MeContext = createContext<Me | null>(null);

export function useApi(): ApiClient {
  const api = useContext(ApiContext);
  if (!api) throw new Error('ApiContext가 없습니다 — AppProviders 안에서 쓰세요');
  return api;
}

export const useToday = (): string => useContext(TodayContext)();

/** 세션 확인(SessionGate)을 지난 화면에서만 쓴다 */
export function useMeData(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error('MeContext가 없습니다 — SessionGate 안에서 쓰세요');
  return me;
}

/** 기관 기준 오늘(YYYY-MM-DD) — 한국 시간(KST, 서머타임 없음). 결재 집계(rules appr-stats)와 같은 날짜 경계(F-1400) */
export function orgToday(d = new Date()): string {
  return new Date(d.getTime() + 9 * 36e5).toISOString().slice(0, 10);
}

/** 이 브라우저 시간대 기준 오늘(YYYY-MM-DD) */
export function localToday(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
