// 세션 만료 감시 컴포넌트 시험 틀(shell-idle-watch.test.ts)
import { render } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { createApiClient } from '@neodb/api-client';
import { AppProviders } from '../src/App';
import { IdleWatch } from '../src/shell/IdleWatch';
import { ToastProvider, Toasts } from '../src/shell/Toast';

function Where() {
  const l = useLocation();
  return <output data-testid="where">{l.pathname + l.search}</output>;
}

export function mountIdle(me: () => Promise<Response>, queryClient: QueryClient = new QueryClient()) {
  const calls: string[] = [];
  const api = createApiClient({
    fetch: async (u, init = {}) => {
      const path = new URL(String(u), 'http://x').pathname;
      calls.push(`${init.method ?? 'GET'} ${path}`);
      if (path === '/api/v1/auth/me') return me();
      return new Response(null, { status: 204 });
    },
  });
  render(
    <AppProviders api={api} queryClient={queryClient}>
      <MemoryRouter initialEntries={['/dictionary?q=1']}>
        <ToastProvider>
          <IdleWatch />
          <Toasts />
          <Routes>
            <Route path="*" element={<Where />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    </AppProviders>,
  );
  return calls;
}

