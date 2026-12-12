// @vitest-environment jsdom
// BH-_shell-061 · TP4004-01 · 02 — 셸의 세션 만료 감시 컴포넌트: 서버 확인 뒤에만 이어 감 · 401이면 만료 화면 · 다른 탭 활동이면 알림을 닫음
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEEP_TEXT, SHARED_KEY, TOUCH_KEY, WARN_MS } from '../src/shell/idleRules';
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
    expect(Number(localStorage.getItem(TOUCH_KEY))).toBeGreaterThan(0);
    // 서버 답 전 — 알림이 남고 이어 간다는 안내는 아직 없다
    expect(screen.queryByRole('alert')).not.toBeNull();
    expect(screen.queryByText(KEEP_TEXT)).toBeNull();
    await act(async () => answer(json(200, { id: 'tda' })));
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.queryByText(WARN, { exact: false })).toBeNull();
    expect(screen.getByText(KEEP_TEXT)).toBeTruthy();
  });

  it('[BH-_shell-061] 서버 확인이 401(서버 쪽 유휴 만료)이면 만료 화면으로 — 복귀 주소는 그 순간의 주소', async () => {
    // 복귀 주소는 브라우저 주소(window.location)에서 읽는다 — 앱의 BrowserRouter와 같게 맞춘다
    window.history.replaceState(null, '', '/dictionary?q=1');
    mount(() => Promise.resolve(json(401, { code: 'SESSION_EXPIRED', message: '만료' })));
    await act(() => vi.advanceTimersByTimeAsync(WARN_MS + 15e3));
    fireEvent.keyDown(document.body, { key: 'Shift' });
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByTestId('where').textContent).toBe(`/error?code=expired&from=${encodeURIComponent('/dictionary?q=1')}`);
    expect(screen.queryByText(KEEP_TEXT)).toBeNull();
  });

  it('[BH-_shell-061] 다른 탭이 공유 시각을 새로 쓰면(storage 이벤트) 이 탭의 알림을 조용히 닫는다 · 30분이면 로그아웃 후 만료 화면', async () => {
    const calls = mount(meOk);
    await act(() => vi.advanceTimersByTimeAsync(WARN_MS + 15e3));
    expect(screen.queryByRole('alert')).not.toBeNull();
    localStorage.setItem(SHARED_KEY, String(Date.now()));
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: SHARED_KEY }));
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(KEEP_TEXT)).toBeNull();
    // 그 시각에서 30분 — 끝낸다
    await act(() => vi.advanceTimersByTimeAsync(30 * 60e3 + 15e3));
    expect(calls).toContain('POST /api/v1/auth/logout');
    expect(screen.getByTestId('where').textContent).toMatch(/^\/error\?code=expired&from=/);
  });
});
