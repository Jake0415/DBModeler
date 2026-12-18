/**
 * 세션 확인 — 시작할 때 authGetMe(GET /api/v1/auth/me)로 나 · 역할 · 할 수 있는 일을 읽는다(TanStack Query).
 * - 임시 비밀번호 세션(me.pwChangeRequired · 403 SESSION_PASSWORD_CHANGE_REQUIRED) → 셸 없이 /login?from=<온 곳>
 *   (변경에 필요한 지금 비밀번호가 메모리에 없으므로 다시 로그인 → 변경 단계. 설계 §13.6 변경 전용 세션 · R-05)
 * - 401 → /login?from=<온 곳> — domain SESSION_EXPIRED면 &expired=1, SESSION_REVOKED면 &revoked=1
 *   (지금 서버는 소문자 unauthenticated만 보내 배너가 붙지 않는다 — F-138 BE 작업 뒤에 붙는다)
 * - 403 → /error?code=403 — 역할을 추측해 need를 만들지 않고, 서버 문구(domain code일 때만)를 이유 줄로 넘긴다(navigation state)
 * - 그 밖(500 · 503 · 네트워크 · 모르는 응답) → /error?code=500&from=<온 곳>&rid=<요청 ID> — rid는 서버가 준 요청 ID(api-client가 꼴을 검사한 값)가 있을 때만(T-P1-16f)
 * 온 곳은 session/returnTo로 검사한 앱 내부 경로만 붙인다(F-148).
 * 앱 안 이동(BH-_shell-059 · 목업 app.js 77줄 ‘화면을 열면 바로 이동’): 경로(pathname)가 바뀔 때마다 ‘들어옴’ 번호를 하나 올리고,
 * 그 들어옴 뒤에 시작한 나 요청의 답으로만 본문을 연다(TP113F-01 — 뒤로 · 앞으로 돌아온 경로도 새 들어옴, 앞 경로에서 시작한 요청은
 * 취소하고 새로 묻는다 → 늦게 온 이전 응답이 새 경로를 열지 않음). 답이 올 때까지 캐시에 남은 성공 · 오류로 판정하지 않는다(TP113F-02).
 * 확인 중에는 셸 본문 자리에 스켈레톤(목업 skel-ov · 디자인 가이드 §6.8 로딩)을 150ms 뒤에 보인다(TP113F-03 — 짧은 확인에서 깜빡이지 않게).
 * 확인 중인지 · 확인을 마친 들어옴 번호는 SessionCheckContext로 셸에 건넨다(시스템 바꾸기 메뉴가 확인 중 요청 보류 · 확인마다 새로 받기 — TP2407f-R1-01).
 * 401 SESSION_REVOKED면 위 갈래대로 /login?revoked=1. 같은 경로의 검색 · 해시(화면 안 탭) · 다시 그리기는 다시 묻지 않는다 → 화면을 바꿀 때마다 나 요청 1건.
 */
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router';
import type { Me } from '@neodb/api-client';
import { MeContext, useApi } from '../context';
import { Shell } from '../shell/Shell';
import { authRedirect, withFrom } from './authRedirect';
import { isPwChangeOnly } from './authError';
import { requestIdOf } from './requestId';
import { safeReturnTo } from './returnTo';
import { SessionCheckContext } from './sessionCheck';
import { applyIdentity, dropSessionData, ME_QUERY_KEY } from './sessionIdentity';
import { exitState } from './sessionExit';
import { clearSessionExpired, markSessionExpired } from './sessionExpiry';
import { draftStore, dropForeignAreaDrafts } from '../pages/system/areaDraft';

export { ME_QUERY_KEY };

export class SessionError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** 요청 ID — 5xx 본문 · 응답 헤더(api-client ClientError.requestId) */
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'SessionError';
  }
}

/**
 * 나 조회. signal을 넘겨 취소가 실제 요청까지 간다(TP113F-06).
 * gate = 세션 확인(SessionGate)이 쓰는 형태 — 캐시가 있으면 마운트 · 오류 뒤 마운트에서 저절로 묻지 않고(조회 시작점은 확인 효과 하나),
 * 요청을 시작할 때 onStart를 부른다(어느 들어옴에 시작한 요청인지 기록 — TP113F-01).
 */
export function useMe(gate?: { onStart: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  return useQuery<Me, SessionError>({
    queryKey: ME_QUERY_KEY,
    queryFn: async ({ signal }) => {
      gate?.onStart();
      const r = await api.call('authGetMe', { signal });
      // 세션이 끝났다(401) — 확인된 나가 있던 세션이면 같은 흐름에서 이전 계정 보호 데이터(나 밖 조회 · 변경 캐시)를 비우고 epoch를 올려
      // 그 세션의 보내기 상태 · 늦은 응답을 버린다(TP6403-RR1-01 · F-1771 — 로그인 화면 마운트에 맡기지 않는다). 나 자신은 로그인 화면이 비운다
      // 만료 표지는 캐시를 비우기(열린 창이 내려감) 전에 — 창이 닫히며 입력을 보관한다(F-1203 · TP6G7D-02)
      if (!r.ok && r.status === 401) markSessionExpired();
      if (!r.ok && r.status === 401 && qc.getQueryData(ME_QUERY_KEY)) dropSessionData(qc);
      if (!r.ok) throw new SessionError(r.status, r.error.code, r.error.message, requestIdOf(r.error));
      // 세션 확인 성공 = 로그인한 계정을 아는 공통 지점(비밀번호 · SSO 모두) — 만료 표지를 내리고 다른 계정의 영역 창 보관 값을 지운다(TP6G7D-04)
      clearSessionExpired();
      const s = draftStore();
      if (s) dropForeignAreaDrafts(s, r.data.id, Date.now());
      // 계정 정체가 바뀐 응답에서만 me 밖 캐시를 비운다 — 같은 정체면 아무것도 지우지 않음(D-056 · sessionIdentity)
      applyIdentity(qc, r.data);
      return r.data;
    },
    retry: false,
    staleTime: 60_000,
    ...(gate ? { refetchOnMount: false, retryOnMount: false } : {}),
  });
}

/** 확인 중 스켈레톤을 보이기 전 기다리는 시간 — 디자인 가이드 §7 움직임(패널 · 토스트 150ms)에 맞춤(로딩 지연 값은 가이드에 없음) */
export const CHECK_SKELETON_DELAY_MS = 150;
const SKEL_W = [40, 70, 55, 85, 60, 45];

/** 세션 확인 중 본문 자리 — 목업 app.js 3925줄 목록 스켈레톤(skel-ov · 6줄 × 6칸)과 같은 모양, 표시 지연 뒤에만 그린다 */
function CheckingBody() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), CHECK_SKELETON_DELAY_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="scroll" aria-busy="true" style={{ position: 'relative' }}>
      {show && (
        <div className="skel-ov" aria-hidden="true">
          {SKEL_W.map((_, r) => (
            <div key={r} className="skel-r">
              {SKEL_W.map((__, c) => (
                <span key={c} className="skel" style={{ width: `${SKEL_W[(r + c) % 6]}%` }} />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SessionGate() {
  const qc = useQueryClient();
  // 요청을 시작한 들어옴 — 조회 함수가 시작할 때 want(효과가 정한 지금 들어옴)를 옮겨 적는다
  const want = useRef(0);
  const began = useRef(-1);
  const q = useMe({ onStart: () => (began.current = want.current) });
  const loc = useLocation();
  // 들어옴 번호 — 경로(pathname)가 바뀔 때마다 하나 올린다(같은 경로로 돌아와도 새 들어옴). 렌더 중 이전 값과 비교해 맞춘다
  const [entry, setEntry] = useState({ path: loc.pathname, n: 0 });
  let n = entry.n;
  if (entry.path !== loc.pathname) {
    n = entry.n + 1;
    setEntry({ path: loc.pathname, n });
  }
  // 확인을 마친 들어옴 — 그 들어옴 뒤에 시작한 요청이 끝났을 때만 적는다(캐시 · 앞 들어옴에서 시작한 요청의 답으로 열지 않음)
  const [checked, setChecked] = useState(-1);
  const checking = checked !== n;
  const { refetch } = q;
  useEffect(() => {
    if (!checking) return;
    let live = true;
    want.current = n;
    void (async () => {
      // 이 들어옴에 시작한 요청이 없으면 앞 들어옴에서 시작한 요청을 취소한다(캐시가 비어 있어도 — 라이브러리의 cancelRefetch는
      // 데이터가 있을 때만 취소하고 아니면 진행 중 요청을 재사용한다) → 그 늦은 답은 버려지고 아래 refetch가 새 요청을 시작한다
      if (began.current !== n) {
        await qc.cancelQueries({ queryKey: ME_QUERY_KEY });
        if (!live) return; // StrictMode 재실행 · 다른 경로로 떠남 — 새 효과가 이어 받는다
      }
      // 진행 중 요청이 이 들어옴 것이면 그것을 기다리고(요청 하나 더 만들지 않음), 아니면 새로 시작
      await refetch({ cancelRefetch: false });
      if (live && began.current === n) setChecked(n);
    })();
    return () => {
      live = false;
    };
  }, [checking, n, refetch, qc]);
  if (q.isPending) return <div id="app" className="bare" aria-busy="true" />;
  if (checking) {
    // 캐시에 남은 오류 · 변경 전용 세션으로 판정하지 않는다 — 이번 답을 기다린다. 셸을 그릴 수 있는 나(성공)만 셸 + 스켈레톤
    if (!q.isSuccess || q.data.pwChangeRequired) return <div id="app" className="bare" aria-busy="true" />;
    return (
      <MeContext.Provider value={q.data}>
        <SessionCheckContext.Provider value={{ checking: true, epoch: checked }}>
          <Shell>
            <CheckingBody />
          </Shell>
        </SessionCheckContext.Provider>
      </MeContext.Provider>
    );
  }
  const here = safeReturnTo(loc.pathname + loc.search + loc.hash);
  if (q.isError) {
    const e = q.error;
    // 401 · 임시 비밀번호 403 · 권한 403 — 화면 목록 요청과 같은 갈래(session/authRedirect)
    const r = authRedirect(e.status, e, here);
    // 401 · 변경 전용 세션은 세션 종료 표지를 붙인다(TP109-14) — 권한 403 · 500은 붙이지 않는다
    if (r) return <Navigate to={r.to} replace state={e.status === 401 || isPwChangeOnly(e.status, e) ? exitState(r.state) : r.state} />;
    return <Navigate to={`/error?${new URLSearchParams({ code: '500', ...(here ? { from: here } : {}), ...(e.requestId ? { rid: e.requestId } : {}) }).toString()}`} replace />;
  }
  if (q.data.pwChangeRequired) return <Navigate to={withFrom('/login', here)} replace state={exitState(null)} />;
  return (
    <MeContext.Provider value={q.data}>
      <SessionCheckContext.Provider value={{ checking: false, epoch: checked }}>
        <Shell />
      </SessionCheckContext.Provider>
    </MeContext.Provider>
  );
}
