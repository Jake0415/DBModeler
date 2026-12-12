// @vitest-environment jsdom
// BH-_shell-061 · TP4004-01 · 02 — 셸의 세션 만료 감시 컴포넌트: 서버 확인 뒤에만 이어 감 · 401이면 만료 화면 · 다른 탭 활동이면 알림을 닫음
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEEP_TEXT, SESSION_KEY, SHARED_KEY, TOUCH_KEY, WARN_MS } from '../src/shell/idleRules';
import { mountIdle as mount } from './idleWatchHarness';

const WARN = '5분 뒤 세션이 끝납니다';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const meOk = () => Promise.resolve(json(200, { id: 'tda' }));

describe('IdleWatch(BH-_shell-061)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('[BH-_shell-061] [계속 쓰기] → 나 조회(서버 활동 갱신)가 성공한 뒤에만 알림을 닫고 ‘세션을 이어 갑니다’', async () => {
    let answer!: (r: Response) => void;
    const calls = mount(() => new Promise<Response>((res) => (answer = res)));
    await act(() => vi.advanceTimersByTimeAsync(WARN_MS + 15e3));
    expect(screen.getByRole('alert').textContent).toContain(WARN);
    expect(Number(localStorage.getItem(SHARED_KEY))).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '계속 쓰기' }));
    expect(calls).toContain('GET /api/v1/auth/me');
    const sentAt = Date.now();
    // 서버 답 전 — 알림이 남고 이어 간다는 안내는 아직 없다 · 공유 확인 시각도 성공 전에는 쓰지 않는다(TP4004-01)
    expect(localStorage.getItem(TOUCH_KEY)).toBeNull();
    expect(screen.queryByRole('alert')).not.toBeNull();
    expect(screen.queryByText(KEEP_TEXT)).toBeNull();
    await act(async () => answer(json(200, { id: 'tda' })));
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(Number(localStorage.getItem(TOUCH_KEY))).toBe(sentAt);
    expect(screen.queryByText(WARN, { exact: false })).toBeNull();
    expect(screen.getByText(KEEP_TEXT)).toBeTruthy();
  });

  it('[BH-_shell-061] 서버 확인이 401(서버 쪽 유휴 만료)이면 만료 화면으로 — 복귀 주소는 그 순간의 주소', async () => {
    // 복귀 주소는 브라우저 주소(window.location)에서 읽는다 — 앱의 BrowserRouter와 같게 맞춘다
    window.history.replaceState(null, '', '/dictionary?q=1');
    const calls = mount(() => Promise.resolve(json(401, { code: 'SESSION_EXPIRED', message: '만료' })));
    await act(() => vi.advanceTimersByTimeAsync(WARN_MS + 15e3));
    fireEvent.keyDown(document.body, { key: 'Shift' });
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByTestId('where').textContent).toBe(`/error?code=expired&from=${encodeURIComponent('/dictionary?q=1')}`);
    expect(screen.queryByText(KEEP_TEXT)).toBeNull();
    // TP4004-R1: 서버가 이미 끝낸 세션 — 추가 로그아웃을 보내지 않는다(늦게 온 401이 다른 탭이 새로 로그인한 쿠키로 로그아웃하지 않게)
    expect(calls).not.toContain('POST /api/v1/auth/logout');
  });

  it('[BH-_shell-061] TP4004-R1 — 지난 세션의 나 조회 401이 다른 탭의 재로그인 뒤 도착해도 로그아웃하지 않고 만료 화면만', async () => {
    localStorage.setItem(SESSION_KEY, 'old');
    let answer!: (r: Response) => void;
    const calls = mount(() => new Promise<Response>((res) => (answer = res)));
    await act(() => vi.advanceTimersByTimeAsync(WARN_MS + 15e3));
    fireEvent.click(screen.getByRole('button', { name: '계속 쓰기' }));
    // 요청이 오가는 사이 다른 탭에서 다시 로그인(새 쿠키 · 새 표지)
    localStorage.setItem(SESSION_KEY, 'new');
    await act(async () => answer(json(401, { code: 'SESSION_EXPIRED', message: '만료' })));
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByTestId('where').textContent).toMatch(/^\/error\?code=expired&from=/);
    expect(calls).not.toContain('POST /api/v1/auth/logout');
    expect(localStorage.getItem(SESSION_KEY), '새 세션의 표지는 그대로').toBe('new');
  });

  it('[BH-_shell-061] TP4004-R1 — 30분으로 스스로 끝낼 때 그 사이 다른 탭이 다시 로그인했으면(표지 바뀜) 로그아웃하지 않는다', async () => {
    localStorage.setItem(SESSION_KEY, 'old');
    const calls = mount(meOk);
    await act(() => vi.advanceTimersByTimeAsync(WARN_MS + 15e3));
    localStorage.setItem(SESSION_KEY, 'new');
    await act(() => vi.advanceTimersByTimeAsync(5 * 60e3 + 15e3));
    expect(screen.getByTestId('where').textContent).toMatch(/^\/error\?code=expired&from=/);
    expect(calls).not.toContain('POST /api/v1/auth/logout');
    expect(localStorage.getItem(SESSION_KEY)).toBe('new');
  });

  it('[BH-_shell-061] 다른 탭이 공유 시각을 새로 쓰면(storage 이벤트) 이 탭의 알림을 조용히 닫는다 · 30분이면 로그아웃 후 만료 화면', async () => {
    localStorage.setItem(SESSION_KEY, 's1');
    const calls = mount(meOk);
    await act(() => vi.advanceTimersByTimeAsync(WARN_MS + 15e3));
    expect(screen.queryByRole('alert')).not.toBeNull();
    // 다른 탭의 입력 + 서버 확인 성공(그 탭이 보낸 시각)
    localStorage.setItem(SHARED_KEY, String(Date.now()));
    localStorage.setItem(TOUCH_KEY, String(Date.now()));
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: TOUCH_KEY }));
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(KEEP_TEXT)).toBeNull();
    // 입력 기준(다른 탭의 마지막 입력)에서 30분 — 그 전에는 끝내지 않고(R21 — 보수적 추정은 알림에만), 지나면 끝낸다
    await act(() => vi.advanceTimersByTimeAsync(30 * 60e3 - 15e3));
    expect(screen.queryByRole('alert'), '입력 기준 25분 알림').not.toBeNull();
    expect(calls).not.toContain('POST /api/v1/auth/logout');
    await act(() => vi.advanceTimersByTimeAsync(30e3));
    expect(calls).toContain('POST /api/v1/auth/logout');
    // 같은 세션이 스스로 끝냈다 — 표지 · 공유 시각을 지운다(R2)
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(localStorage.getItem(SHARED_KEY)).toBeNull();
    expect(screen.getByTestId('where').textContent).toMatch(/^\/error\?code=expired&from=/);
  });
});
