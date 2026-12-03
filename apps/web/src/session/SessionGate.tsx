/**
 * 세션 확인 — 시작할 때 authGetMe(GET /api/v1/auth/me)로 나 · 역할 · 할 수 있는 일을 읽는다(TanStack Query).
 * - 401(AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED) → /login?from=<온 곳>[&expired=1] (로그인 화면은 T-P1-08)
 * - 403 · 그 밖의 오류 → /error?code=403|500 (오류 화면은 T-P1-08)
 */
import { useQuery } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router';
import type { Me } from '@neodb/api-client';
import { MeContext, useApi } from '../context';
import { Shell } from '../shell/Shell';

export const ME_QUERY_KEY = ['auth', 'me'] as const;

export class SessionError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'SessionError';
  }
}

export function useMe() {
  const api = useApi();
  return useQuery<Me, SessionError>({
    queryKey: ME_QUERY_KEY,
    queryFn: async () => {
      const r = await api.call('authGetMe', {});
      if (!r.ok) throw new SessionError(r.status, r.error.code, r.error.message);
      return r.data;
    },
    retry: false,
    staleTime: 60_000,
  });
}

export function SessionGate() {
  const q = useMe();
  const loc = useLocation();
  if (q.isPending) return <div id="app" className="bare" aria-busy="true" />;
  if (q.isError) {
    const e = q.error;
    if (e.status === 401) {
      const p = new URLSearchParams({ from: loc.pathname + loc.search });
      if (e.code === 'SESSION_EXPIRED') p.set('expired', '1');
      return <Navigate to={`/login?${p.toString()}`} replace />;
    }
    return <Navigate to={`/error?code=${e.status === 403 ? 403 : 500}`} replace />;
  }
  return (
    <MeContext.Provider value={q.data}>
      <Shell />
    </MeContext.Provider>
  );
}
