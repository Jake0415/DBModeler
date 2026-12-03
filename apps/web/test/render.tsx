// 화면 시험 도우미 — 실제 App을 메모리 라우터로 그린다. API는 가짜 서버(fetch 함수)로 응답만 정한다.
import { render } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { createApiClient, type ApiClient } from '@neodb/api-client';
import { MemoryRouter, useLocation } from 'react-router';
import { AppProviders, AppRoutes } from '../src/App';

/** 가짜 서버 응답 — 던지면 fetch가 거부된 것(네트워크 실패)으로 본다. Response를 그대로 돌려주면 그대로 쓴다(본문 읽기 실패 등) */
export type Responder = (url: string, init: RequestInit) => { status: number; body?: unknown } | Response;

/** 지금 주소를 시험에서 읽을 수 있게 숨은 칸에 적는다 */
function LocationProbe() {
  const l = useLocation();
  return <output data-testid="location">{l.pathname + l.search}</output>;
}

/** wrapApi = 실제 api-client를 감싸 바꿔 끼운다(예: call이 예상 못 한 예외를 던지는 경우) */
export function renderApp(path: string, responder: Responder, today = '2026-12-03', wrapApi: (api: ApiClient) => ApiClient = (a) => a) {
  const calls: Array<{ url: string; method: string }> = [];
  const fetchFn: typeof fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, method: init.method ?? 'GET' });
    const r = responder(url, init);
    if (r instanceof Response) return r;
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  };
  const api = wrapApi(createApiClient({ fetch: fetchFn }));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <AppProviders api={api} queryClient={queryClient} today={() => today}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
        <LocationProbe />
      </MemoryRouter>
    </AppProviders>,
  );
  return { ...view, calls, queryClient };
}
