/**
 * 세션 확인 — 시작할 때 authGetMe(GET /api/v1/auth/me)로 나 · 역할 · 할 수 있는 일을 읽는다(TanStack Query).
 * - 임시 비밀번호 세션(me.pwChangeRequired · 403 SESSION_PASSWORD_CHANGE_REQUIRED) → 셸 없이 /login?from=<온 곳>
 *   (변경에 필요한 지금 비밀번호가 메모리에 없으므로 다시 로그인 → 변경 단계. 설계 §13.6 변경 전용 세션 · R-05)
 * - 401 → /login?from=<온 곳> — domain SESSION_EXPIRED면 &expired=1, SESSION_REVOKED면 &revoked=1
 *   (지금 서버는 소문자 unauthenticated만 보내 배너가 붙지 않는다 — F-138 BE 작업 뒤에 붙는다)
 * - 403 → /error?code=403 — 역할을 추측해 need를 만들지 않고, 서버 문구(domain code일 때만)를 이유 줄로 넘긴다(navigation state)
 * - 그 밖(500 · 503 · 네트워크 · 모르는 응답) → /error?code=500&from=<온 곳>
 * 온 곳은 session/returnTo로 검사한 앱 내부 경로만 붙인다(F-148).
 * 앱 안 이동(BH-_shell-059 · 목업 app.js 77줄 ‘화면을 열면 바로 이동’): 경로(pathname)가 바뀌면 나를 서버에 다시 묻고, 답이 올 때까지
 * 셸 본문을 비워 둔다(새 화면 내용을 먼저 그리지 않음) — 401 SESSION_REVOKED면 위 갈래대로 /login?revoked=1.
 * 같은 경로의 검색 · 해시(화면 안 탭) · 다시 그리기는 다시 묻지 않는다 → 화면을 바꿀 때마다 나 요청 1건.
 */
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router';
import type { Me } from '@neodb/api-client';
import { MeContext, useApi } from '../context';
import { Shell } from '../shell/Shell';
import { authRedirect, withFrom } from './authRedirect';
import { isPwChangeOnly } from './authError';
import { safeReturnTo } from './returnTo';
import { exitState } from './sessionExit';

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
  // 서버에 나를 확인한 경로 — 처음 읽기(캐시 없음)는 그 읽기가 확인이다. 캐시로 들어왔으면(오류 화면에서 돌아옴 등) 한 번 묻는다
  const [checked, setChecked] = useState<string | null>(() => (q.isPending ? loc.pathname : null));
  const checking = checked !== loc.pathname;
  const { refetch } = q;
  useEffect(() => {
    if (!checking) return;
    let live = true;
    const path = loc.pathname;
    // 이미 읽는 중이면 그 읽기를 같이 기다린다(요청을 하나 더 만들지 않음)
    void refetch({ cancelRefetch: false }).finally(() => {
      if (live) setChecked(path);
    });
    return () => {
      live = false;
    };
  }, [checking, loc.pathname, refetch]);
  if (q.isPending) return <div id="app" className="bare" aria-busy="true" />;
  const here = safeReturnTo(loc.pathname + loc.search + loc.hash);
  if (q.isError) {
    const e = q.error;
    // 401 · 임시 비밀번호 403 · 권한 403 — 화면 목록 요청과 같은 갈래(session/authRedirect)
    const r = authRedirect(e.status, e, here);
    // 401 · 변경 전용 세션은 세션 종료 표지를 붙인다(TP109-14) — 권한 403 · 500은 붙이지 않는다
    if (r) return <Navigate to={r.to} replace state={e.status === 401 || isPwChangeOnly(e.status, e) ? exitState(r.state) : r.state} />;
    return <Navigate to={`/error?${new URLSearchParams({ code: '500', ...(here ? { from: here } : {}) }).toString()}`} replace />;
  }
  if (q.data.pwChangeRequired) return <Navigate to={withFrom('/login', here)} replace state={exitState(null)} />;
  return (
    <MeContext.Provider value={q.data}>
      {checking ? (
        <Shell>
          <div className="pad" aria-busy="true" />
        </Shell>
      ) : (
        <Shell />
      )}
    </MeContext.Provider>
  );
}
