// 바구니 패널만 그리는 도우미 — 검사 포트(check)를 바꿔 끼워 그린다(dict-check-panel.test.ts)
import { render } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { createApiClient } from '@neodb/api-client';
import { AppProviders } from '../src/App';
import { RequestPanel } from '../src/pages/dictionary/request/RequestPanel';
import type { DictCheckPort } from '../src/pages/dictionary/request/check';
import { MeContext } from '../src/context';
import { ToastProvider, Toasts } from '../src/shell/Toast';
import { meOf } from './fixtures';
import type { Responder } from './render';

/** toasts = 셸처럼 토스트를 그린다(패널이 띄운 알림 문구를 단언할 때) */
export function renderPanel(uid: string, responder: Responder, check: DictCheckPort, opts: { toasts?: boolean } = {}) {
  const api = createApiClient({
    fetch: async (u, init = {}) => {
      const r = await responder(String(u), init);
      return r instanceof Response ? r : new Response(JSON.stringify(r.body ?? null), { status: r.status, headers: { 'content-type': 'application/json' } });
    },
  });
  const panel = <RequestPanel uid={uid} open={{ kind: 'word', nonce: 1, by: uid }} onClose={() => {}} check={check} />;
  return render(
    <AppProviders api={api} queryClient={new QueryClient()}>
      <MemoryRouter>
        <MeContext value={meOf(uid)}>
          {opts.toasts ? (
            <ToastProvider>
              {panel}
              <Toasts />
            </ToastProvider>
          ) : (
            panel
          )}
        </MeContext>
      </MemoryRouter>
    </AppProviders>,
  );
}
