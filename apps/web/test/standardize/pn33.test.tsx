// @vitest-environment jsdom
// PN-33(모델 화면 표준 판정) — 열린 엔터티 상태 점(stdAlignList?entityId=) · 이름 입력 멈춘 뒤 한 번 판정(stdAlignJudgeNames) · 조회 전용이면 판정 없음 ·
// 표준 맞추기 주소(맥락 · 돌아올 주소) · 돌아왔을 때 남은 할 일 안내(목업 model.html 2788 ~ 2795줄).
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { createApiClient } from '@neodb/api-client';
import { AppProviders } from '../../src/App';
import { ToastProvider, Toasts } from '../../src/shell/Toast';
import { JudgeLine, StdDot, nextNote, stdUrl, useEntityJudge, useNameJudge, useStdReturnNote, JUDGE_DELAY_MS } from '../../src/pages/standardize/pn33';
import { A1, BASIS, ROWS, countsOf, row } from './stdServer';

afterEach(() => cleanup());

type Sent = { method: string; path: string; body: unknown };
function harness(ui: React.ReactNode, o: { areaState?: 'edit' | 'review'; path?: string; state?: unknown } = {}) {
  const sent: Sent[] = [];
  const api = createApiClient({
    fetch: async (input, init = {}) => {
      const u = new URL(String(input), 'http://x');
      sent.push({ method: init.method ?? 'GET', path: u.pathname + u.search, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
      const body =
        u.pathname === '/api/v1/areas/a1'
          ? { ...A1, version: { ...A1.version, state: o.areaState ?? 'edit' } }
          : u.pathname.endsWith('/std-align/judge')
            ? { basis: BASIS, items: [{ name: '고객번호', st: 'okapply', code: 'T-HAVE', reason: 'term_unset', cand: null, proposal: { termId: 'T-1', name: '고객번호', phys: 'CUST_NO', domainId: 'D-7' } }] }
            : { head: { state: 'fresh', basis: BASIS, counts: countsOf(ROWS), builtAt: null, stale: false }, items: ROWS.filter((r) => r.entityId === 'E1'), nextCursor: null, import: null };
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

function NameProbe({ name, enabled }: { name: string; enabled: boolean }) {
  const r = useNameJudge('E1', name, enabled);
  return <div data-testid="j">{r ? <JudgeLine row={r} /> : '없음'}</div>;
}
function DotProbe() {
  const m = useEntityJudge('a1', 4, 'E1');
  return <div data-testid="d">{[...m.values()].map((r) => <StdDot key={r.itemId} row={r} />)}</div>;
}

describe('PN-33', () => {
  it('[PN-33][BH-model-014] 열린 엔터티만 stdAlignList?entityId= — 속성 상태 점(dot-i s-<상태> · 제목 = 판정 이름)', async () => {
    const { sent } = harness(<DotProbe />);
    await waitFor(() => expect(document.querySelectorAll('.dot-i').length).toBeGreaterThan(0));
    expect(sent.some((s) => s.path.startsWith('/api/v1/areas/a1/versions/4/std-align?entityId=E1'))).toBe(true);
    const dot = document.querySelector<HTMLElement>('.dot-i[data-st="okapply"]')!;
    expect(dot.className).toBe('dot-i s-comb');
    expect(dot.title).toBe('사전에 있음 — 용어 미지정');
  });
  it('[PN-33][LG-R03][BH-model-163] 이름 입력이 멈춘 뒤 한 번만 판정 — 제안 용어 · 약어 표시', async () => {
    const { sent } = harness(<NameProbe name="고객번호" enabled />);
    await waitFor(() => expect(screen.getByTestId('j').textContent).toBe('사전에 있음 고객번호 · CUST_NO'), { timeout: JUDGE_DELAY_MS + 2000 });
    const j = sent.filter((s) => s.path.endsWith('/std-align/judge'));
    expect(j).toHaveLength(1);
    expect(j[0]!.body).toEqual({ items: [{ entityId: 'E1', name: '고객번호' }] });
    expect(j[0]!.path).toBe('/api/v1/areas/a1/versions/4/std-align/judge');
  });
  it('[PN-33] 조회 전용(편집 불가) · 결재 중 버전이면 판정하지 않음', async () => {
    const a = harness(<NameProbe name="고객번호" enabled={false} />);
    await act(async () => new Promise((r) => setTimeout(r, JUDGE_DELAY_MS + 150)));
    expect(a.sent.filter((s) => s.path.endsWith('/judge'))).toHaveLength(0);
    cleanup();
    const b = harness(<NameProbe name="고객번호" enabled />, { areaState: 'review' });
    await act(async () => new Promise((r) => setTimeout(r, JUDGE_DELAY_MS + 150)));
    expect(b.sent.filter((s) => s.path.endsWith('/judge'))).toHaveLength(0);
    expect(screen.getByTestId('j').textContent).toBe('없음');
  });
  it('[PN-33][BH-model-246] 표준 맞추기 주소 — f=todo · 맥락 e · a · 돌아올 주소(모델, 그 엔터티 초점)', () => {
    expect(stdUrl('a1', 'E1', 'at1')).toBe('/standardize?area=a1&f=todo&e=E1&a=at1&back=%2Fmodel%3Farea%3Da1%26focus%3DE1');
    expect(stdUrl('a1')).toBe('/standardize?area=a1&f=todo&back=%2Fmodel%3Farea%3Da1');
  });
  it('[PN-33][BH-model-491] 남은 할 일 안내 — 없음 · 사전에 있음 · 검수 위반만 · 사전에 없음', () => {
    expect(nextNote({ area: 'a1', todo: 0, have: 0, unreg: 0, rule: 0, req: 1 })).toEqual({ text: '표준 맞추기에 남은 할 일이 없습니다 — 모델 검증으로 넘어가세요', next: 'check' });
    expect(nextNote({ area: 'a1', todo: 3, have: 2, unreg: 1, rule: 0, req: 1 })).toEqual({ text: '남은 할 일 3건(사전에 있음 2 · 미등록 단어 1 · 신청 중 1) — 사전에 있는 용어는 표준 맞추기에서 바로 적용합니다', next: 'std' });
    expect(nextNote({ area: 'a1', todo: 1, have: 0, unreg: 0, rule: 1, req: 0 }).text).toBe('남은 할 일 1건(검수 기준 위반 1) — 검수 기준 위반 1건 — 이름을 고치거나 예외로');
    expect(nextNote({ area: 'a1', todo: 2, have: 0, unreg: 2, rule: 0, req: 0 }).next).toBe('wiz');
  });
  it('[PN-33][BH-model-491] 돌아오면 이동 상태(stdApplied)로 안내 토스트 한 번 + [표준 맞추기로 돌아가기] → f=todo', async () => {
    function Probe() {
      useStdReturnNote('a1');
      return null;
    }
    const { router } = harness(<Probe />, { state: { stdApplied: { area: 'a1', todo: 2, have: 2, unreg: 0, rule: 0, req: 0 } } });
    expect(await screen.findByText('남은 할 일 2건(사전에 있음 2) — 사전에 있는 용어는 표준 맞추기에서 바로 적용합니다')).toBeTruthy();
    act(() => screen.getByRole('button', { name: '표준 맞추기로 돌아가기' }).click());
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe('/standardize?area=a1&f=todo'));
  });
  it('[PN-33] 다른 영역의 결과 · 모양이 틀린 상태는 무시', async () => {
    function Probe() {
      useStdReturnNote('a1');
      return <span>probe</span>;
    }
    harness(<Probe />, { state: { stdApplied: { area: 'a9', todo: 2, have: 2, unreg: 0, rule: 0, req: 0 } } });
    await screen.findByText('probe');
    await act(async () => new Promise((r) => setTimeout(r, 30)));
    expect(screen.queryByText(/남은 할 일/)).toBeNull();
  });
});

it('[PN-33] 시험 행 검산', () => {
  expect(row({ itemId: 'z' }).st).toBe('ok');
});
