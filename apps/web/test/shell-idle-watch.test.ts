// @vitest-environment jsdom
// BH-_shell-061 · TP4004-01 · 02 — 셸의 세션 만료 감시 컴포넌트: 서버 확인 뒤에만 이어 감 · 401이면 만료 화면 · 다른 탭 활동이면 알림을 닫음
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTO_KEY, IDLE_MS, KEEP_TEXT, SESSION_KEY, SHARED_KEY, TOUCH_KEY, WAIT_MS, WARN_MS } from '../src/shell/idleRules';
import { mountIdle as mount } from './idleWatchHarness';
import { createElement } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { createApiClient } from '@neodb/api-client';
import { AppProviders } from '../src/App';
import { useMe } from '../src/session/SessionGate';
import { ME_QUERY_KEY, identityEpochNow } from '../src/session/sessionIdentity';
import { meOf } from './fixtures';
import { type Pins, pinsFor } from '../src/pages/datatypes/send';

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
    let n = 0;
    let answer!: (r: Response) => void;
    // 첫 요청 = 화면을 연 뒤 자동 확인(바로 성공 — 알림이 입력 기준 25분에 뜬다), 그 뒤 = [계속 쓰기](답을 붙잡아 둔다)
    const calls = mount(() => (++n === 1 ? meOk() : new Promise<Response>((res) => (answer = res))));
    await act(() => vi.advanceTimersByTimeAsync(WARN_MS + 15e3));
    expect(screen.getByRole('alert').textContent).toContain(WARN);
    expect(Number(localStorage.getItem(SHARED_KEY))).toBeGreaterThan(0);
    const confirmedAt = Number(localStorage.getItem(TOUCH_KEY));
    fireEvent.click(screen.getByRole('button', { name: '계속 쓰기' }));
    expect(calls.filter((c) => c === 'GET /api/v1/auth/me')).toHaveLength(2);
    const sentAt = Date.now();
    // 서버 답 전 — 알림이 남고 이어 간다는 안내는 아직 없다 · 공유 확인 시각도 성공 전에는 쓰지 않는다(TP4004-01)
    expect(Number(localStorage.getItem(TOUCH_KEY))).toBe(confirmedAt);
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

  // 수정 4 — 01 일부: 만료 시각에 [계속 쓰기]의 확인 답이 아직 없으면 최대 10초 기다린다(재기 간격 15초와 상관없이 10초에 다시 잰다)
  const lateMount = () => {
    let n = 0;
    let answer!: (r: Response) => void;
    // 첫 요청 = 화면을 연 뒤 자동 확인(바로 성공), 그 뒤 = [계속 쓰기](답을 붙잡아 둔다)
    const calls = mount(() => (++n === 1 ? meOk() : new Promise<Response>((res) => (answer = res))));
    return { calls, answer: (r: Response) => answer(r) };
  };
  it('[BH-_shell-061] 01 — 만료 1초 전 [계속 쓰기]의 성공 답이 만료 시각 뒤에 와도 로그아웃하지 않고 이어 간다', async () => {
    const { calls, answer } = lateMount();
    await act(() => vi.advanceTimersByTimeAsync(IDLE_MS - 1000));
    fireEvent.click(screen.getByRole('button', { name: '계속 쓰기' }));
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(screen.getByTestId('where').textContent).toBe('/dictionary?q=1');
    await act(async () => answer(json(200, { id: 'tda' })));
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByText(KEEP_TEXT)).toBeTruthy();
    // 기다림 타이머(만료 시각 + 10초) · 다음 재기가 지나도 끝내지 않는다
    await act(() => vi.advanceTimersByTimeAsync(20e3));
    expect(screen.getByTestId('where').textContent).toBe('/dictionary?q=1');
    expect(calls).not.toContain('POST /api/v1/auth/logout');
  });
  it('[BH-_shell-061] 01 — 답이 10초 넘게 없으면 만료 시각 + 10초에 만료 화면(다음 재기를 기다리지 않음)', async () => {
    const { calls } = lateMount();
    await act(() => vi.advanceTimersByTimeAsync(IDLE_MS - 1000));
    fireEvent.click(screen.getByRole('button', { name: '계속 쓰기' }));
    await act(() => vi.advanceTimersByTimeAsync(1000 + WAIT_MS - 100));
    expect(screen.getByTestId('where').textContent).toBe('/dictionary?q=1');
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(calls).toContain('POST /api/v1/auth/logout');
    expect(screen.getByTestId('where').textContent).toMatch(/^\/error\?code=expired&from=/);
  });

  // 수정 5 — R31: 자동 확인은 Web Locks(AUTO_KEY) 안에서 공유 기록(세션 표지:마지막 공유 입력 시각)을 차지한 탭만 보낸다
  const withLocks = (request: (name: string, cb: () => unknown) => Promise<unknown>) => {
    const spy = vi.fn(request);
    Object.defineProperty(navigator, 'locks', { value: { request: spy }, configurable: true });
    return spy;
  };
  const me = (calls: string[]) => calls.filter((c) => c === 'GET /api/v1/auth/me').length;
  afterEach(() => {
    delete (navigator as { locks?: unknown }).locks;
  });
  it('[BH-_shell-061] R31 — 자동 확인은 잠금 안에서 공유 기록을 쓰고 보낸다 · 다른 탭이 같은 입력으로 이미 보냈으면 보내지 않는다', async () => {
    localStorage.setItem(SESSION_KEY, 's1');
    const spy = withLocks(async (_n, cb) => cb());
    const opened = Date.now();
    const calls = mount(meOk);
    await act(() => vi.advanceTimersByTimeAsync(90e3));
    expect(spy).toHaveBeenCalledWith(AUTO_KEY, expect.any(Function));
    expect(me(calls)).toBe(1);
    expect(localStorage.getItem(AUTO_KEY)).toBe(`s1:${opened}`);
    cleanup();
    // 두 번째 탭 — 같은 세션 · 같은 공유 입력 시각을 다른 탭이 이미 차지했다
    localStorage.setItem(SHARED_KEY, String(Date.now()));
    localStorage.setItem(AUTO_KEY, `s1:${Date.now()}`);
    const calls2 = mount(meOk);
    await act(() => vi.advanceTimersByTimeAsync(90e3));
    expect(me(calls2), '다른 탭이 보냈다 — 보내지 않음').toBe(0);
  });
  it('[BH-_shell-061] R31 — 잠금 요청이 실패하면(콜백 없이 거절) 이 탭에서 공유 기록만으로 한 번 보낸다', async () => {
    withLocks(() => Promise.reject(new Error('denied')));
    const calls = mount(meOk);
    await act(() => vi.advanceTimersByTimeAsync(90e3));
    expect(me(calls)).toBe(1);
    expect(localStorage.getItem(AUTO_KEY)).toMatch(/^:\d+$/);
  });
});

describe('TP6403-RR1-01 — 세션 끝(유휴 만료 · 다른 탭 로그아웃)이면 캐시와 계정 정체 epoch(보내기 Pins)를 함께 버린다', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  /** 앞 세션의 캐시 · 보내기 Pins — 끝난 뒤 하나도 이어지지 않아야 한다 */
  const before = (qc: QueryClient) => {
    qc.setQueryData(['types', 'list', identityEpochNow()], { items: ['앞 계정'] });
    return { epoch: identityEpochNow(), pins: pinsFor(qc, identityEpochNow()) };
  };
  const nothingLeft = (qc: QueryClient, b: { epoch: number; pins: Pins }) => {
    expect(identityEpochNow()).toBeGreaterThan(b.epoch);
    expect(pinsFor(qc, identityEpochNow())).not.toBe(b.pins);
    expect(qc.getQueryCache().getAll().filter((q) => q.state.data !== undefined)).toEqual([]);
  };
  it('서버 쪽 유휴 만료(401)로 만료 화면에 가면', async () => {
    const qc = new QueryClient();
    const b = before(qc);
    mount(() => Promise.resolve(json(401, { code: 'SESSION_EXPIRED', message: '만료' })), qc);
    await act(() => vi.advanceTimersByTimeAsync(WARN_MS + 15e3));
    fireEvent.keyDown(document.body, { key: 'Shift' });
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByTestId('where').textContent).toMatch(/^\/error\?code=expired&from=/);
    nothingLeft(qc, b);
  });
  it('30분 유휴로 스스로 로그아웃하고 만료 화면에 가면', async () => {
    localStorage.setItem(SESSION_KEY, 'mine');
    const qc = new QueryClient();
    const b = before(qc);
    const calls = mount(meOk, qc);
    await act(() => vi.advanceTimersByTimeAsync(WARN_MS + 15e3));
    await act(() => vi.advanceTimersByTimeAsync(5 * 60e3 + 15e3));
    expect(screen.getByTestId('where').textContent).toMatch(/^\/error\?code=expired&from=/);
    expect(calls).toContain('POST /api/v1/auth/logout');
    nothingLeft(qc, b);
  });
  it('다른 탭이 로그아웃해 세션 표지를 지우면(storage 신호) 이 탭도', async () => {
    localStorage.setItem(SESSION_KEY, 'mine');
    const qc = new QueryClient();
    mount(meOk, qc);
    const b = before(qc);
    localStorage.removeItem(SESSION_KEY);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: SESSION_KEY, oldValue: 'mine', newValue: null, storageArea: localStorage }));
    });
    nothingLeft(qc, b);
  });
  it('나 조회가 401로 세션 끊김을 알리면(확인된 세션이 있던 때) — epoch를 올려 그 세션의 보내기 상태 · 늦은 응답을 버린다', async () => {
    vi.useRealTimers();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(ME_QUERY_KEY, meOf('tda'));
    const b = { epoch: identityEpochNow(), pins: pinsFor(qc, identityEpochNow()) };
    const api = createApiClient({ fetch: async () => json(401, { code: 'SESSION_EXPIRED', message: '만료' }) });
    const { result } = renderHook(() => useMe(), { wrapper: ({ children }) => createElement(AppProviders, { api, queryClient: qc, children }) });
    await act(() => qc.refetchQueries({ queryKey: ME_QUERY_KEY }));
    await waitFor(() => expect(result.current.error?.status).toBe(401));
    expect(identityEpochNow()).toBeGreaterThan(b.epoch);
    expect(pinsFor(qc, identityEpochNow())).not.toBe(b.pins);
  });
  it('다른 탭의 새 로그인(표지 바뀜)은 세션 끝 신호가 아니다 — 계정 바뀜은 행위자 확인(BH-_shell-062)이 맡는다', async () => {
    localStorage.setItem(SESSION_KEY, 'mine');
    const qc = new QueryClient();
    mount(meOk, qc);
    const b = before(qc);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: SESSION_KEY, oldValue: 'mine', newValue: 'other', storageArea: localStorage }));
    });
    expect([identityEpochNow(), pinsFor(qc, identityEpochNow())]).toEqual([b.epoch, b.pins]);
  });
});
