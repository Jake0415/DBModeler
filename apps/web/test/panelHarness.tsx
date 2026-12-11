// 바구니 패널만 그리는 도우미 — 검사 포트(check)를 바꿔 끼워 그린다(dict-check-panel.test.ts)
import { render } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { createApiClient } from '@neodb/api-client';
import { AppProviders } from '../src/App';
import { RequestPanel } from '../src/pages/dictionary/request/RequestPanel';
import type { DictCheckPort } from '../src/pages/dictionary/request/check';
import { MeContext } from '../src/context';
import { meOf } from './fixtures';
import type { Responder } from './render';

export function renderPanel(uid: string, responder: Responder, check: DictCheckPort) {
  const api = createApiClient({
    fetch: async (u, init = {}) => {
      const r = await responder(String(u), init);
      return r instanceof Response ? r : new Response(JSON.stringify(r.body ?? null), { status: r.status, headers: { 'content-type': 'application/json' } });
    },
  });
  return render(
    <AppProviders api={api} queryClient={new QueryClient()}>
      <MemoryRouter>
        <MeContext value={meOf(uid)}>
          <RequestPanel uid={uid} open={{ kind: 'word', nonce: 1, by: uid }} onClose={() => {}} check={check} />
        </MeContext>
      </MemoryRouter>
    </AppProviders>,
  );
}
