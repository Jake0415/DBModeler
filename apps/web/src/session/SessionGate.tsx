/**
 * 세션 확인 — 시작할 때 authGetMe(GET /api/v1/auth/me)로 나 · 역할 · 할 수 있는 일을 읽는다(TanStack Query).
 * - 임시 비밀번호 세션(me.pwChangeRequired · 403 SESSION_PASSWORD_CHANGE_REQUIRED) → 셸 없이 /login?from=<온 곳>
 *   (변경에 필요한 지금 비밀번호가 메모리에 없으므로 다시 로그인 → 변경 단계. 설계 §13.6 변경 전용 세션 · R-05)
 * - 401 → /login?from=<온 곳> — domain SESSION_EXPIRED면 &expired=1, SESSION_REVOKED면 &revoked=1
 *   (지금 서버는 소문자 unauthenticated만 보내 배너가 붙지 않는다 — F-138 BE 작업 뒤에 붙는다)
 * - 403 → /error?code=403 — 역할을 추측해 need를 만들지 않고, 서버 문구(domain code일 때만)를 이유 줄로 넘긴다(navigation state)
 * - 그 밖(500 · 503 · 네트워크 · 모르는 응답) → /error?code=500&from=<온 곳>
 * 온 곳은 session/returnTo로 검사한 앱 내부 경로만 붙인다(F-148).
 */
import { useQuery } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router';
import type { Me } from '@neodb/api-client';
import { MeContext, useApi } from '../context';
import { Shell } from '../shell/Shell';
import { isPwChangeOnly } from './authError';
import { safeReturnTo } from './returnTo';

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

/** 로그인 · 오류 화면 주소 — 온 곳(검사 통과한 것만)과 덧붙일 값 */
function withFrom(path: string, from: string | null, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  if (from) p.set('from', from);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

export function SessionGate() {
  const q = useMe();
  const loc = useLocation();
  if (q.isPending) return <div id="app" className="bare" aria-busy="true" />;
  const here = safeReturnTo(loc.pathname + loc.search + loc.hash);
  if (q.isError) {
    const e = q.error;
    if (e.status === 401) {
      const extra: Record<string, string> = e.code === 'SESSION_EXPIRED' ? { expired: '1' } : e.code === 'SESSION_REVOKED' ? { revoked: '1' } : {};
      return <Navigate to={withFrom('/login', here, extra)} replace />;
    }
    if (isPwChangeOnly(e.status, e)) return <Navigate to={withFrom('/login', here)} replace />;
    if (e.status === 403) {
      // 소문자 code는 api-client가 서버 문구를 버려 SERVER_INTERNAL의 일반 문구만 남는다 — 이유로 쓰지 않는다
      const state = e.code !== 'SERVER_INTERNAL' && e.message ? { reason: e.message } : null;
      return <Navigate to="/error?code=403" replace state={state} />;
    }
    return <Navigate to={`/error?${new URLSearchParams({ code: '500', ...(here ? { from: here } : {}) }).toString()}`} replace />;
  }
  if (q.data.pwChangeRequired) return <Navigate to={withFrom('/login', here)} replace />;
  return (
    <MeContext.Provider value={q.data}>
      <Shell />
    </MeContext.Provider>
  );
}
