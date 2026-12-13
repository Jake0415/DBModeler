// 화면 시험 도우미 — 실제 App을 메모리 데이터 라우터(createMemoryRouter — main.tsx의 createBrowserRouter와 같은 형태)로 그린다. API는 가짜 서버(fetch 함수)로 응답만 정한다.
import { Profiler, StrictMode, useEffect } from 'react';
import { act, configure, render } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { createApiClient, type ApiClient } from '@neodb/api-client';
import { RouterProvider, createMemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router';
import { AppProviders, AppRoutes } from '../src/App';
import { createAppApi } from '../src/session/actor';

/**
 * 가짜 서버 응답 — 던지면 fetch가 거부된 것(네트워크 실패)으로 본다. Response를 그대로 돌려주면 그대로 쓴다(본문 읽기 실패 등).
 * Promise를 돌려주면 그것이 풀릴 때 응답한다(응답을 기다리는 사이에 화면을 떠나는 경우 등).
 */
type Answer = { status: number; body?: unknown } | Response;
export type Responder = (url: string, init: RequestInit) => Answer | Promise<Answer>;

// F-447: 전체 vitest(포크 여러 개) 부하에서는 디바운스 · 가짜 응답 · 라우터 이동(전환으로 미뤄 반영)이 기본 1초 대기 안에 끝나지 않을 때가 있다.
// waitFor · findBy의 기본 대기만 늘린다 — 기대값은 그대로이고, 맞으면 바로 끝나므로 평소 시간은 같다. 시험 하나의 시간 한도(5초)보다 짧게 둔다.
configure({ asyncUtilTimeout: 3000 });

/** 지금 주소를 시험에서 읽을 수 있게 숨은 칸에 적는다 */
function LocationProbe() {
  const l = useLocation();
  return (
    <>
      <output data-testid="location">{l.pathname + l.search}</output>
      <output data-testid="location-hash">{l.hash}</output>
    </>
  );
}

/** 시험이 주소 창 · 뒤로 가기처럼 이동할 수 있게 navigate를 바깥에 건넨다 */
function NavProbe({ handle }: { handle: { go: NavigateFunction | null } }) {
  const nav = useNavigate();
  useEffect(() => {
    handle.go = nav;
  }, [handle, nav]);
  return null;
}

/** path = 주소 또는 위치(상태 포함 — 새로 고침은 같은 history 항목의 상태를 그대로 다시 읽는다). wrapApi = 실제 api-client를 감싸 바꿔 끼운다(예: call이 예상 못 한 예외를 던지는 경우) */
export function renderApp(
  path: string | { pathname: string; search?: string; hash?: string; state?: unknown },
  responder: Responder,
  today = '2026-12-03',
  wrapApi: (api: ApiClient) => ApiClient = (a) => a,
  /** strict = main.tsx처럼 StrictMode로 감싼다(effect 두 번 실행 확인) */
  /** appApi = main.tsx와 같은 앱 API(행위자 헤더 공급 + 409 SESSION_ACTOR_MISMATCH 감지 — session/actor createAppApi) */
  /** onCommit = 앱 트리가 커밋될 때마다(DOM 반영 직후 · 효과 실행 전 — React Profiler onRender) 부른다(첫 렌더 결과 확인) */
  /** apprToday = 결재 머문 일 · 기한 계산의 오늘(KST — 주지 않으면 today와 같다, TP4107-R05) */
  opts: { strict?: boolean; appApi?: boolean; onCommit?: () => void; apprToday?: string } = {},
) {
  const calls: Array<{ url: string; method: string }> = [];
  const fetchFn: typeof fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, method: init.method ?? 'GET' });
    const r = await responder(url, init);
    if (r instanceof Response) return r;
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  };
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const api = wrapApi(opts.appApi ? createAppApi(queryClient, fetchFn) : createApiClient({ fetch: fetchFn }));
  const handle: { go: NavigateFunction | null } = { go: null };
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <>
            <AppRoutes />
            <LocationProbe />
            <NavProbe handle={handle} />
          </>
        ),
      },
    ],
    { initialEntries: [path] },
  );
  const app = (
    <AppProviders api={api} queryClient={queryClient} today={() => today} {...(opts.apprToday ? { apprToday: () => opts.apprToday! } : {})}>
      <RouterProvider router={router} />
    </AppProviders>
  );
  const onCommit = opts.onCommit;
  const tree = onCommit ? (
    <Profiler id="app" onRender={() => onCommit()}>
      {app}
    </Profiler>
  ) : (
    app
  );
  const view = render(opts.strict ? <StrictMode>{tree}</StrictMode> : tree);
  /** 주소를 열거나(문자열) 뒤로 · 앞으로 가기(숫자) — 앱 안 이동(새로 읽기 아님, 캐시가 남는다) */
  const go = (to: string | number) =>
    act(() => {
      if (typeof to === 'number') void handle.go!(to);
      else void handle.go!(to);
    });
  return { ...view, calls, queryClient, go, router };
}
