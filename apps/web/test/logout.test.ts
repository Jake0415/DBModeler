// @vitest-environment jsdom
// 로그아웃 — 성공(또는 이미 세션 없음 401)일 때만 세션 캐시를 비우고 /login.
// 그 밖의 실패(서버 오류 · 네트워크)는 사용자 메뉴에 이유(§11.2 실패 문구) + [로그아웃 다시 시도] — 서버 세션이 남은 채 로그아웃된 줄 알지 않게.
// 수정 1: TP107-02. 계약: authLogout(POST /api/v1/auth/logout) — apps/api auth.controller.ts 72~79(@SessionOnly, 200 { ok: true })
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { checkMessageForm } from '@neodb/domain';
import { failureText } from '../src/session/failure';
import { ME_QUERY_KEY } from '../src/session/SessionGate';
import { renderApp } from './render';
import { meOf } from './fixtures';

type Reply = { status: number; body?: unknown } | 'network';

/** 로그아웃 응답을 차례로 돌려주는 가짜 서버 */
function server(replies: Reply[]) {
  const queue = [...replies];
  return (url: string, init: RequestInit) => {
    if (url.endsWith('/api/v1/auth/me')) return { status: 200, body: meOf('tmod') };
    if (url.endsWith('/api/v1/auth/logout') && init.method === 'POST') {
      const r = queue.shift() ?? { status: 200, body: { ok: true } };
      if (r === 'network') throw new TypeError('Failed to fetch');
      return r;
    }
    return { status: 404 };
  };
}

async function openUserMenu() {
  const btn = await screen.findByRole('button', { name: '사용자 메뉴 · 시험 모델러(외주)' });
  fireEvent.click(btn);
  return screen.getByRole('menu', { name: '사용자 메뉴' });
}

const location = () => screen.getByTestId('location').textContent;
const logoutCalls = (calls: Array<{ url: string; method: string }>) => calls.filter((c) => c.url === '/api/v1/auth/logout' && c.method === 'POST').length;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('로그아웃 — TP107-02', () => {
  it('성공(200)이면 세션 캐시를 비우고 /login', async () => {
    const { calls, queryClient } = renderApp('/', server([{ status: 200, body: { ok: true } }]));
    const menu = await openUserMenu();
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toBeTruthy();
    const item = within(menu).getByRole('menuitem', { name: '로그아웃' });
    fireEvent.click(item);
    expect(item.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(item); // 응답 전에 또 눌러도 한 번만 보낸다
    await waitFor(() => expect(location()).toBe('/login'));
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined();
    expect(logoutCalls(calls)).toBe(1);
  });

  it('이미 세션이 없으면(401) 로그아웃된 것으로 보고 캐시를 비우고 /login', async () => {
    const { queryClient } = renderApp('/', server([{ status: 401, body: { code: 'SESSION_EXPIRED', message: '세션이 만료됐습니다' } }]));
    const menu = await openUserMenu();
    fireEvent.click(within(menu).getByRole('menuitem', { name: '로그아웃' }));
    await waitFor(() => expect(location()).toBe('/login'));
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined();
  });

  it('서버 오류(500)면 이동하지 않고 캐시를 지키며, 메뉴에 이유(§11.2 실패 문구) + [로그아웃 다시 시도]', async () => {
    const { calls, queryClient } = renderApp('/', server([{ status: 500, body: 'oops' }, { status: 200, body: { ok: true } }]));
    const menu = await openUserMenu();
    fireEvent.click(within(menu).getByRole('menuitem', { name: '로그아웃' }));
    const alert = await within(menu).findByRole('alert');
    expect(alert.textContent).toBe('로그아웃하지 않았습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요');
    expect(checkMessageForm(alert.textContent!, 'failure')).toEqual([]);
    expect(location()).toBe('/');
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toBeTruthy();
    const retry = within(menu).getByRole('menuitem', { name: '로그아웃 다시 시도' });
    expect(retry.getAttribute('aria-describedby')).toBe(alert.id);
    // 다시 시도 → 이번엔 성공
    fireEvent.click(retry);
    await waitFor(() => expect(location()).toBe('/login'));
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined();
    expect(logoutCalls(calls)).toBe(2);
  });

  it('네트워크 실패면 이동하지 않고 같은 형식의 이유 + 다시 시도', async () => {
    const { queryClient } = renderApp('/', server(['network']));
    const menu = await openUserMenu();
    fireEvent.click(within(menu).getByRole('menuitem', { name: '로그아웃' }));
    const alert = await within(menu).findByRole('alert');
    expect(alert.textContent).toBe('로그아웃하지 않았습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요');
    expect(location()).toBe('/');
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toBeTruthy();
    expect(within(menu).getByRole('menuitem', { name: '로그아웃 다시 시도' })).toBeTruthy();
  });

  it('출처 검사 실패(403)는 서버 문구의 원인 · 다음 행동을 그대로 쓴다', async () => {
    renderApp(
      '/',
      server([{ status: 403, body: { code: 'SESSION_ORIGIN_MISMATCH', message: '요청을 처리하지 않았습니다. 다른 출처에서 온 요청입니다. NeoDB 화면에서 다시 시도하세요' } }]),
    );
    const menu = await openUserMenu();
    fireEvent.click(within(menu).getByRole('menuitem', { name: '로그아웃' }));
    const alert = await within(menu).findByRole('alert');
    expect(alert.textContent).toBe('로그아웃하지 않았습니다. 다른 출처에서 온 요청입니다. NeoDB 화면에서 다시 시도하세요');
    expect(location()).toBe('/');
  });
});

describe('실패 문구 failureText — §11.2 형식', () => {
  it('세 문장 꼴이 아닌 문구(모르는 응답)는 일시적 오류의 원인 · 다음 행동으로', () => {
    const text = failureText('로그아웃', { message: '권한이 없습니다' });
    expect(text).toBe('로그아웃하지 않았습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요');
    expect(checkMessageForm(text, 'failure')).toEqual([]);
  });
});
