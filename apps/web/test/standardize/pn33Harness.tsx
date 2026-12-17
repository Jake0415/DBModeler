// PN-33 시험 도우미(JSX) — 공급자 · 라우터 · 토스트 안에 시험 부품을 그리고 보낸 요청을 남긴다. 판정 응답은 고정.
import { render } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { createApiClient } from '@neodb/api-client';
import { AppProviders } from '../../src/App';
import { ToastProvider, Toasts } from '../../src/shell/Toast';
import { JudgeLine, StdDot, useEntityJudge, useNameJudge, useStdReturnNote } from '../../src/pages/standardize/pn33';
import type { StdAlignRow } from '../../src/pages/standardize/port';
import { A1, BASIS, ROWS, countsOf } from './stdServer';

type Sent = { method: string; path: string; body: unknown };
export function harness(ui: ReactNode, o: { areaState?: 'edit' | 'review'; path?: string; state?: unknown; /** 판정 목록 행(부를 때마다 — 재판정 흉내) */ rows?: () => StdAlignRow[]; /** 엔터티별 판정 목록 응답을 늦춘다(F-1720) */ hold?: (entityId: string) => Promise<void> | undefined } = {}) {
  const sent: Sent[] = [];
  const api = createApiClient({
    fetch: async (input, init = {}) => {
      const u = new URL(String(input), 'http://x');
      sent.push({ method: init.method ?? 'GET', path: u.pathname + u.search, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
      const ent = u.searchParams.get('entityId') ?? 'E1';
      const wait = o.hold?.(ent);
      if (wait) await wait;
      const body =
        u.pathname === '/api/v1/areas/a1'
          ? { ...A1, version: { ...A1.version, state: o.areaState ?? 'edit' } }
          : u.pathname.endsWith('/std-align/judge')
            ? { basis: BASIS, items: [{ name: '고객번호', st: 'okapply', code: 'T-HAVE', reason: 'term_unset', cand: null, proposal: { termId: 'T-1', name: '고객번호', phys: 'CUST_NO', domainId: 'D-7' } }] }
            : { head: { state: 'fresh', basis: BASIS, counts: countsOf(ROWS), builtAt: null, stale: false }, items: (o.rows ? o.rows() : ROWS).filter((r) => r.entityId === ent), nextCursor: null, import: null };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  const router = createMemoryRouter([{ path: '*', element: (
        <ToastProvider>
          {ui}
          <Toasts />
        </ToastProvider>
      ) }], { initialEntries: [{ pathname: '/model', search: '?area=a1', state: o.state ?? null }] });
  render(
    <AppProviders api={api} queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { sent, router };
}

export function NameProbe({ name, enabled }: { name: string; enabled: boolean }) {
  const r = useNameJudge('E1', name, enabled);
  return <div data-testid="j">{r ? <JudgeLine row={r} /> : '없음'}</div>;
}
export function DotProbe() {
  const m = useEntityJudge('a1', 4, 'E1');
  return <div data-testid="d">{[...m.values()].map((r) => <StdDot key={r.itemId} row={r} />)}</div>;
}
/** 지문을 주고 받은 판정 — itemId:s (지금 문서와 지문이 다른 행은 빠진다 — T-P5-G6F4) */
export function SigProbe({ sigs, attrs }: { sigs: ReadonlyMap<string, string>; attrs?: readonly { id: string; name: string }[] }) {
  const m = useEntityJudge('a1', 4, 'E1', sigs, attrs);
  return <div data-testid="sig">{[...m.values()].map((r) => `${r.itemId}:${r.s}`).sort().join(',') || '없음'}</div>;
}
/** 엔터티를 바꾸는 판정(F-1720) — [다음 엔터티]를 누르면 E1 → E2 */
export function SwitchProbe() {
  const [e, setE] = useState('E1');
  const m = useEntityJudge('a1', 4, e);
  return (
    <>
      <button type="button" onClick={() => setE('E2')}>
        다음 엔터티
      </button>
      <div data-testid="sw">{[...m.values()].map((r) => `${r.entityId}/${r.itemId}:${r.s}`).sort().join(',') || '없음'}</div>
    </>
  );
}
export const switchUi = () => <SwitchProbe />;
/** attrs = 판정이 있어야 할 지금 엔터티 속성(id · 이름) — 행이 빠졌거나 이름이 다르면 대기(TP5G6F4-01 · 03) */
export const sigUi = (sigs: ReadonlyMap<string, string>, attrs?: readonly { id: string; name: string }[]) => <SigProbe sigs={sigs} {...(attrs ? { attrs } : {})} />;

function ReturnProbe({ label }: { label?: string }) {
  useStdReturnNote('a1');
  return label ? <span>{label}</span> : null;
}
export const dotUi = () => <DotProbe />;
export const nameUi = (name: string, enabled: boolean) => <NameProbe name={name} enabled={enabled} />;
export const returnUi = (label?: string) => <ReturnProbe {...(label ? { label } : {})} />;
