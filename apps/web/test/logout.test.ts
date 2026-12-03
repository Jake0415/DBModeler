// @vitest-environment jsdom
// 로그아웃 — 성공(또는 이미 세션 없음 401)일 때만 세션 캐시를 비우고 로그아웃 안내(/error?code=logout — app.js 3676줄, T-P1-08).
// 그 밖의 실패(서버 오류 · 네트워크)는 사용자 메뉴에 이유(§11.2 실패 문구) + [로그아웃 다시 시도] — 서버 세션이 남은 채 로그아웃된 줄 알지 않게.
// 수정 2: TP107-05 — 요청이 예외로 끝나도(본문 읽기 실패 · 예상 못 한 throw) 진행 상태를 풀고 같은 안내 + 다시 시도.
// 수정 1: TP107-02. 계약: authLogout(POST /api/v1/auth/logout) — apps/api auth.controller.ts 72~79(@SessionOnly, 200 { ok: true })
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ApiClient } from '@neodb/api-client';
import { checkMessageForm } from '@neodb/domain';
import { failureText } from '../src/session/failure';
import { ME_QUERY_KEY } from '../src/session/SessionGate';
import { renderApp } from './render';
import { meOf } from './fixtures';

type Reply = { status: number; body?: unknown } | Response | 'network';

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
  it('성공(200)이면 세션 캐시를 비우고 로그아웃 안내(/error?code=logout)', async () => {
    const { calls, queryClient } = renderApp('/', server([{ status: 200, body: { ok: true } }]));
    const menu = await openUserMenu();
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toBeTruthy();
    const item = within(menu).getByRole('menuitem', { name: '로그아웃' });
    fireEvent.click(item);
    expect(item.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(item); // 응답 전에 또 눌러도 한 번만 보낸다
    await waitFor(() => expect(location()).toBe('/error?code=logout'));
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined();
    expect(logoutCalls(calls)).toBe(1);
  });

  it('이미 세션이 없으면(401) 로그아웃된 것으로 보고 캐시를 비우고 로그아웃 안내(/error?code=logout)', async () => {
    const { queryClient } = renderApp('/', server([{ status: 401, body: { code: 'SESSION_EXPIRED', message: '세션이 만료됐습니다' } }]));
    const menu = await openUserMenu();
    fireEvent.click(within(menu).getByRole('menuitem', { name: '로그아웃' }));
    await waitFor(() => expect(location()).toBe('/error?code=logout'));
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
    await waitFor(() => expect(location()).toBe('/error?code=logout'));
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

const JSON_HEADERS = { 'content-type': 'application/json' };
const TEMPORARY = '로그아웃하지 않았습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요';

/** 헤더(상태)는 왔는데 본문을 읽는 중에 연결이 끊긴 응답 — 본문 스트림이 읽을 때 오류를 낸다 */
const brokenStream = (status: number) =>
  new Response(
    new ReadableStream({
      pull(c) {
        c.error(new TypeError('terminated'));
      },
    }),
    { status, headers: JSON_HEADERS },
  );

/** text() · json()이 거부되는 응답 */
function rejectingBody(status: number): Response {
  const res = new Response(null, { status, headers: JSON_HEADERS });
  const fail = () => Promise.reject(new TypeError('body stream already read'));
  res.text = fail;
  res.json = fail;
  return res;
}

/** 첫 authLogout 호출에서만 api.call 자체가 실패한다(fetch까지 가지 않음) — sync: 부르는 자리에서 던짐 · async: 거부된 약속 */
const failingOnce = (how: 'sync' | 'async') => (real: ApiClient): ApiClient => {
  let failed = false;
  const call: ApiClient['call'] = (id, args) => {
    if (id === 'authLogout' && !failed) {
      failed = true;
      const e = new Error('예상 못 한 오류');
      if (how === 'sync') throw e;
      return Promise.reject(e);
    }
    return real.call(id, args);
  };
  return { ...real, call };
};

describe('로그아웃 요청이 예외로 끝날 때 — TP107-05', () => {
  /** 실패: 진행 상태가 풀리고 · 이유(role=alert) · 캐시 그대로 · 이동 없음 → 다시 시도하면 /login */
  /** pending = 응답을 기다리는 동안이 있는가(부르는 자리에서 바로 던지면 기다림 없이 곧바로 풀린다) */
  async function failsThenRetries(view: ReturnType<typeof renderApp>, sentAfterRetry: number, pending = true) {
    const menu = await openUserMenu();
    const item = within(menu).getByRole('menuitem', { name: '로그아웃' });
    fireEvent.click(item);
    expect(item.getAttribute('aria-busy')).toBe(pending ? 'true' : null);
    const alert = await within(menu).findByRole('alert');
    expect(alert.textContent).toBe(TEMPORARY);
    expect(checkMessageForm(alert.textContent!, 'failure')).toEqual([]);
    const retry = within(menu).getByRole('menuitem', { name: '로그아웃 다시 시도' });
    expect(retry.getAttribute('aria-busy')).toBeNull(); // 진행 상태가 풀렸다
    expect(retry.getAttribute('aria-describedby')).toBe(alert.id);
    expect(location()).toBe('/');
    expect(view.queryClient.getQueryData(ME_QUERY_KEY)).toBeTruthy(); // 세션 캐시는 지우지 않는다
    // 다시 시도할 수 있다 — 요청이 다시 나가고, 이번엔 끝난다
    fireEvent.click(retry);
    await waitFor(() => expect(location()).toBe('/error?code=logout'));
    expect(view.queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined();
    expect(logoutCalls(view.calls)).toBe(sentAfterRetry);
  }

  it('응답 본문 읽기 실패(200 헤더 뒤 연결 끊김) → 진행 상태 해제 · 이유 · 다시 시도(이미 로그아웃됐으면 401 → /login)', async () => {
    const view = renderApp('/', server([brokenStream(200), { status: 401, body: { code: 'SESSION_EXPIRED', message: '세션이 만료됐습니다' } }]));
    await failsThenRetries(view, 2);
  });

  it('응답 본문 읽기 거부(500 · text/json이 reject) → 진행 상태 해제 · 이유 · 다시 시도', async () => {
    const view = renderApp('/', server([rejectingBody(500), { status: 200, body: { ok: true } }]));
    await failsThenRetries(view, 2);
  });

  it('fetch 거부(네트워크) → 진행 상태 해제 · 이유 · 다시 시도', async () => {
    const view = renderApp('/', server(['network', { status: 200, body: { ok: true } }]));
    await failsThenRetries(view, 2);
  });

  // 아래 둘: 첫 시도는 fetch 전에 실패해서 실제로 나간 요청은 다시 시도 한 번뿐
  it('예상 못 한 throw(api.call이 부르는 자리에서 던짐) → 진행 상태가 남지 않음 · 이유 · 다시 시도', async () => {
    const view = renderApp('/', server([{ status: 200, body: { ok: true } }]), undefined, failingOnce('sync'));
    await failsThenRetries(view, 1, false);
  });

  it('예상 못 한 거부(api.call의 약속이 거부됨) → 진행 상태 해제 · 이유 · 다시 시도', async () => {
    const view = renderApp('/', server([{ status: 200, body: { ok: true } }]), undefined, failingOnce('async'));
    await failsThenRetries(view, 1);
  });
});

describe('실패 문구 failureText — §11.2 형식', () => {
  it('오류 정보가 없으면(예외로 끝난 요청) 일시적 오류의 원인 · 다음 행동으로', () => {
    const text = failureText('로그아웃');
    expect(text).toBe(TEMPORARY);
    expect(checkMessageForm(text, 'failure')).toEqual([]);
  });


  it('세 문장 꼴이 아닌 문구(모르는 응답)는 일시적 오류의 원인 · 다음 행동으로', () => {
    const text = failureText('로그아웃', { message: '권한이 없습니다' });
    expect(text).toBe('로그아웃하지 않았습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요');
    expect(checkMessageForm(text, 'failure')).toEqual([]);
  });
});
