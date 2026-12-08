// @vitest-environment jsdom
// 세션 확인(SessionGate) — 임시 비밀번호 세션 차단(R-05 · 설계 §13.6 변경 전용 세션), 401 → 로그인(만료 · 회수 배너), 403 · 500 → 오류 화면.
// F-159: 모델 트리 접힘 저장값을 사용자가 바뀌면 다시 읽는다.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, renderHook, screen, waitFor } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { useTreeMin } from '../src/shell/treeMin';

const location = () => screen.getByTestId('location').textContent;
const noShell = () => {
  expect(screen.queryByRole('button', { name: /사용자 메뉴/ })).toBeNull();
  expect(screen.queryByRole('navigation')).toBeNull();
};

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('임시 비밀번호 세션 — 변경 단계 밖 접근 차단', () => {
  it('[R-05] pwChangeRequired 사용자가 홈(/)을 열면 셸 · 메뉴 없이 로그인(변경 단계)으로', async () => {
    renderApp('/', fakeAuth(meOf('tdatmp')).responder);
    await waitFor(() => expect(location()).toBe('/login?from=%2F'));
    expect(await screen.findByRole('heading', { name: '로그인' })).toBeTruthy();
    noShell();
  });

  it('[R-05] pwChangeRequired 사용자가 /mypage · /approvals를 열어도 같다 — 돌아갈 주소만 붙인다', async () => {
    for (const path of ['/mypage', '/approvals?doc=REQ-1']) {
      renderApp(path, fakeAuth(meOf('tdatmp')).responder);
      await waitFor(() => expect(location()).toBe(`/login?from=${encodeURIComponent(path)}`));
      noShell();
      cleanup();
    }
  });

  it('[R-05] 다른 요청이 변경 전용 세션 403(SESSION_PASSWORD_CHANGE_REQUIRED)을 돌려줘도 오류 화면 403이 아니라 로그인으로', async () => {
    const f = fakeAuth(null);
    f.state.meError = { status: 403, body: { code: 'SESSION_PASSWORD_CHANGE_REQUIRED', message: '요청을 처리하지 않았습니다. 임시 비밀번호로 로그인했습니다. 새 비밀번호를 먼저 정하세요' } };
    renderApp('/settings', f.responder);
    await waitFor(() => expect(location()).toBe('/login?from=%2Fsettings'));
    noShell();
  });
});

describe('세션 없음 · 만료 · 회수 → 로그인', () => {
  it('[BH-login-018] 401 SESSION_EXPIRED → expired=1 + 돌아갈 주소', async () => {
    const f = fakeAuth(null);
    f.state.meError = { status: 401, body: { code: 'SESSION_EXPIRED', message: '요청을 처리하지 않았습니다. 세션이 만료됐습니다. 다시 로그인하세요' } };
    renderApp('/db-catalog?area=rq', f.responder);
    await waitFor(() => expect(location()).toBe('/login?from=%2Fdb-catalog%3Farea%3Drq&expired=1'));
    expect(document.querySelector('#lg-banner b')?.textContent).toBe('DB 카탈로그');
  });

  it('[BH-login-006] 401 SESSION_REVOKED → revoked=1', async () => {
    const f = fakeAuth(null);
    f.state.meError = { status: 401, body: { code: 'SESSION_REVOKED', message: 'x' } };
    renderApp('/', f.responder);
    await waitFor(() => expect(location()).toBe('/login?from=%2F&revoked=1'));
  });

  it('지금 서버의 401 unauthenticated(소문자)는 돌아갈 주소만 — 만료 배너 없음(F-138 뒤에 나온다)', async () => {
    renderApp('/dict-history', fakeAuth(null).responder);
    await waitFor(() => expect(location()).toBe('/login?from=%2Fdict-history'));
    expect(document.querySelector('#lg-banner .banner')).toBeNull();
  });
});

describe('그 밖의 실패 → 오류 화면', () => {
  it('[BH-error-005] 403 권한 거부는 /error?code=403 — 서버 문구를 이유 줄에(역할을 추측해 need를 만들지 않음)', async () => {
    const f = fakeAuth(null);
    f.state.meError = { status: 403, body: { code: 'FORBIDDEN', message: 'Admin만 할 수 있습니다' } };
    renderApp('/ops-status', f.responder);
    await waitFor(() => expect(location()).toBe('/error?code=403'));
    expect(await screen.findByText('Admin만 할 수 있습니다')).toBeTruthy();
    expect(document.querySelector('.err')?.textContent).not.toContain('역할이 필요합니다');
  });

  it('500 · 503(SERVER_UNAVAILABLE) · 소문자 오류는 /error?code=500 + 돌아갈 주소', async () => {
    for (const body of [{ code: 'SERVER_INTERNAL', message: 'x' }, { code: 'SERVER_UNAVAILABLE', message: 'x' }, { code: 'db_down', message: 'x' }]) {
      const f = fakeAuth(null);
      f.state.meError = { status: body.code === 'SERVER_INTERNAL' ? 500 : 503, body };
      renderApp('/db-catalog?area=rq', f.responder);
      await waitFor(() => expect(location()).toBe('/error?code=500&from=%2Fdb-catalog%3Farea%3Drq'));
      expect(await screen.findByRole('heading', { name: '요청을 처리하지 못했습니다' })).toBeTruthy();
      cleanup();
    }
  });

  it('[T-P1-16f][MS-error-7] 500 응답의 요청 ID를 주소 rid로 넘긴다 — 안전한 꼴만, 아니면 붙이지 않는다', async () => {
    const f = fakeAuth(null);
    f.state.meError = { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x', requestId: 'E-20261206-0A1B2C3D' } };
    renderApp('/db-catalog?area=rq', f.responder);
    await waitFor(() => expect(location()).toBe('/error?code=500&from=%2Fdb-catalog%3Farea%3Drq&rid=E-20261206-0A1B2C3D'));
    cleanup();
    const g = fakeAuth(null);
    g.state.meError = { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x', requestId: 'a b<c>' } };
    renderApp('/db-catalog?area=rq', g.responder);
    await waitFor(() => expect(location()).toBe('/error?code=500&from=%2Fdb-catalog%3Farea%3Drq'));
  });
});

describe('모델 트리 접힘 저장값 — F-159', () => {
  it('[F-159] 사용자가 바뀌면 그 사용자의 저장값을 다시 읽는다', () => {
    localStorage.setItem('neodb-tree-min-tadm', '1');
    localStorage.setItem('neodb-tree-min-tmod', '0');
    const { result, rerender } = renderHook(({ id }) => useTreeMin(id, true, false), { initialProps: { id: 'tadm' } });
    expect(result.current[0]).toBe(true);
    rerender({ id: 'tmod' });
    expect(result.current[0]).toBe(false);
    rerender({ id: 'tnone' });
    expect(result.current[0]).toBe(false); // 저장값 없음 → 기본값
    act(() => result.current[1](true));
    expect(localStorage.getItem('neodb-tree-min-tnone')).toBe('1');
    expect(localStorage.getItem('neodb-tree-min-tmod')).toBe('0');
    rerender({ id: 'tadm' });
    expect(result.current[0]).toBe(true);
  });
});

describe('앱 안 이동 때 세션 다시 확인(BH-_shell-059)', () => {
  const meCalls = (calls: Array<{ url: string }>) => calls.filter((c) => c.url.endsWith('/api/v1/auth/me')).length;

  it('[BH-_shell-059] 주 메뉴 이동(다른 경로)마다 나를 다시 묻는다 — 같은 경로의 검색(탭) 바꾸기 · 같은 경로 다시 그리기는 묻지 않는다', async () => {
    const f = fakeAuth(meOf('tda'));
    const view = renderApp('/dict-history', f.responder);
    expect(await screen.findByRole('heading', { name: '표준 사전 변경 내역' })).toBeTruthy();
    const base = meCalls(view.calls);
    expect(base).toBe(1);
    await view.go('/db-catalog');
    await waitFor(() => expect(document.querySelector('[data-screen="db-catalog.html"]')).not.toBeNull());
    expect(meCalls(view.calls)).toBe(base + 1);
    // 같은 화면 안 탭(검색) · 같은 경로 — 다시 묻지 않는다
    await view.go('/db-catalog?area=rq');
    await view.go('/db-catalog?area=rq#x');
    await view.go('/db-catalog');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(meCalls(view.calls)).toBe(base + 1);
  });

  it('[BH-_shell-059] 회수된 세션(401 SESSION_REVOKED) — 메뉴로 다른 화면을 열면 그 화면을 그리지 않고 /login?revoked=1로', async () => {
    const f = fakeAuth(meOf('tda'));
    const view = renderApp('/dict-history', f.responder);
    expect(await screen.findByRole('heading', { name: '표준 사전 변경 내역' })).toBeTruthy();
    f.state.meError = { status: 401, body: { code: 'SESSION_REVOKED', message: 'x' } };
    const seen: string[] = [];
    const mo = new MutationObserver(() => {
      if (document.querySelector('[data-screen="db-catalog.html"]')) seen.push('model');
    });
    mo.observe(document.body, { childList: true, subtree: true });
    await view.go('/db-catalog');
    await waitFor(() => expect(location()).toBe('/login?from=%2Fdb-catalog&revoked=1'));
    mo.disconnect();
    expect(seen, '확인 중 새 화면 내용을 그리면 안 된다').toEqual([]);
    noShell();
  });

  /** 나 요청을 붙잡아 두는 가짜 서버 — hold 동안 온 요청은 차례로 쌓이고, 시험이 하나씩 답한다(늦게 오는 응답) */
  function heldMe(f: ReturnType<typeof fakeAuth>) {
    const held: Array<(a: { status: number; body?: unknown }) => void> = [];
    const signals: Array<AbortSignal | null | undefined> = [];
    const ctl = { hold: false, held, signals };
    const responder: Responder = (url, init) => {
      if (ctl.hold && url.endsWith('/api/v1/auth/me')) {
        signals.push(init?.signal);
        return new Promise((res) => held.push(res));
      }
      return f.responder(url, init);
    };
    return { ctl, responder };
  }
  const ok = (f: ReturnType<typeof fakeAuth>) => ({ status: 200, body: f.state.me });
  const revoked = { status: 401, body: { code: 'SESSION_REVOKED', message: 'x' } };
  const flush = () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

  it('[BH-_shell-059][TP113F-01] A → B 확인 중 A로 돌아가면 A도 다시 확인한다 — 이전 확인값(A)으로 본문을 바로 열지 않고, 이번 확인이 401이면 로그인으로', async () => {
    const f = fakeAuth(meOf('tda'));
    const { ctl, responder } = heldMe(f);
    const view = renderApp('/dict-history', responder);
    expect(await screen.findByRole('heading', { name: '표준 사전 변경 내역' })).toBeTruthy();
    const base = meCalls(view.calls);
    ctl.hold = true;
    await view.go('/db-catalog');
    await view.go(-1);
    await flush();
    await waitFor(() => expect(location()).toBe('/dict-history'));
    expect(screen.queryByRole('heading', { name: '표준 사전 변경 내역' }), '돌아온 A도 확인 전에는 열지 않는다').toBeNull();
    expect(meCalls(view.calls), '경로에 들어올 때마다 요청 1건').toBe(base + 2);
    // B 확인의 늦은 성공은 A를 열지 않는다
    await act(async () => ctl.held[0]!(ok(f)));
    await flush();
    expect(screen.queryByRole('heading', { name: '표준 사전 변경 내역' })).toBeNull();
    // A에 들어온 뒤 시작한 확인이 401 회수 → 로그인
    await act(async () => ctl.held[1]!(revoked));
    await waitFor(() => expect(location()).toBe('/login?from=%2Fdict-history&revoked=1'));
    noShell();
  });

  it('[BH-_shell-059][TP113F-01] 뒤로 간 A에서 앞으로 B — 확인 중 앞으로 가도 B에 들어온 뒤 시작한 확인으로만 연다', async () => {
    const f = fakeAuth(meOf('tda'));
    const { ctl, responder } = heldMe(f);
    const view = renderApp('/dict-history', responder);
    expect(await screen.findByRole('heading', { name: '표준 사전 변경 내역' })).toBeTruthy();
    await view.go('/db-catalog');
    await waitFor(() => expect(document.querySelector('[data-screen="db-catalog.html"]')).not.toBeNull());
    const base = meCalls(view.calls);
    ctl.hold = true;
    await view.go(-1);
    await view.go(1);
    await flush();
    await waitFor(() => expect(location()).toBe('/db-catalog'));
    expect(document.querySelector('[data-screen="db-catalog.html"]'), '앞으로 온 B도 확인 전에는 열지 않는다').toBeNull();
    expect(meCalls(view.calls)).toBe(base + 2);
    await act(async () => ctl.held[0]!(ok(f)));
    await flush();
    expect(document.querySelector('[data-screen="db-catalog.html"]')).toBeNull();
    await act(async () => ctl.held[1]!(ok(f)));
    await waitFor(() => expect(document.querySelector('[data-screen="db-catalog.html"]')).not.toBeNull());
  });

  it('[BH-_shell-059][TP113F-01] 연속 이동 A → B → C — C에 들어오기 전에 시작한 B 확인의 성공으로 C를 열지 않는다', async () => {
    const f = fakeAuth(meOf('tda'));
    const { ctl, responder } = heldMe(f);
    const view = renderApp('/dict-history', responder);
    expect(await screen.findByRole('heading', { name: '표준 사전 변경 내역' })).toBeTruthy();
    const base = meCalls(view.calls);
    ctl.hold = true;
    await view.go('/db-catalog');
    await view.go('/candidates');
    await flush();
    expect(meCalls(view.calls), '경로에 들어올 때마다 요청 1건').toBe(base + 2);
    await act(async () => ctl.held[0]!(ok(f)));
    await flush();
    expect(document.querySelector('[data-screen="candidates.html"]'), 'B 확인의 늦은 성공으로 C가 열리면 안 된다').toBeNull();
    expect(document.querySelector('[data-screen="db-catalog.html"]')).toBeNull();
    await act(async () => ctl.held[1]!(ok(f)));
    await waitFor(() => expect(document.querySelector('[data-screen="candidates.html"]')).not.toBeNull());
    expect(meCalls(view.calls)).toBe(base + 2);
  });

  it('[BH-_shell-059][TP113F-01] 빈 캐시 — 첫 확인 응답 전에 A → B로 가면 A 요청은 취소하고, A 요청의 성공만으로 B를 열지 않는다 · B에 들어온 뒤 시작한 요청 1건의 성공으로 연다', async () => {
    const f = fakeAuth(meOf('tda'));
    const { ctl, responder } = heldMe(f);
    ctl.hold = true;
    const view = renderApp('/dict-history', responder);
    await flush();
    expect(meCalls(view.calls), '처음 들어옴 — 요청 1건').toBe(1);
    await view.go('/db-catalog');
    await flush();
    await waitFor(() => expect(location()).toBe('/db-catalog'));
    expect(meCalls(view.calls), 'B에 들어온 뒤 새 요청 1건').toBe(2);
    expect(ctl.signals[0]?.aborted, 'A 요청은 실제 요청까지 취소된다(signal)').toBe(true);
    expect(ctl.signals[1]?.aborted).toBe(false);
    // A에 들어왔을 때 시작한 요청의 늦은 성공 — B를 열지 않는다
    await act(async () => ctl.held[0]!(ok(f)));
    await flush();
    expect(document.querySelector('[data-screen="db-catalog.html"]'), 'A 요청의 성공으로 B가 열리면 안 된다').toBeNull();
    expect(screen.queryByRole('heading', { name: '표준 사전 변경 내역' })).toBeNull();
    await act(async () => ctl.held[1]!(ok(f)));
    await waitFor(() => expect(document.querySelector('[data-screen="db-catalog.html"]')).not.toBeNull());
    await flush();
    expect(meCalls(view.calls)).toBe(2);
  });

  it('[BH-_shell-059][TP113F-01] 빈 캐시 — 첫 확인 응답 전에 A → B, B 요청이 401이면 A 요청이 성공해도 B를 그리지 않고 로그인으로', async () => {
    const f = fakeAuth(meOf('tda'));
    const { ctl, responder } = heldMe(f);
    ctl.hold = true;
    const view = renderApp('/dict-history', responder);
    await flush();
    await view.go('/db-catalog');
    await flush();
    await act(async () => ctl.held[0]!(ok(f)));
    await flush();
    expect(document.querySelector('[data-screen="db-catalog.html"]')).toBeNull();
    await act(async () => ctl.held[1]!(revoked));
    await waitFor(() => expect(location()).toBe('/login?from=%2Fdb-catalog&revoked=1'));
    noShell();
  });

  it('[BH-_shell-059][TP113F-01] 연속 이동 A → B → C — B 확인은 성공 · C 확인이 401이면 C를 그리지 않고 로그인으로', async () => {
    const f = fakeAuth(meOf('tda'));
    const { ctl, responder } = heldMe(f);
    const view = renderApp('/dict-history', responder);
    expect(await screen.findByRole('heading', { name: '표준 사전 변경 내역' })).toBeTruthy();
    ctl.hold = true;
    const seen: string[] = [];
    const mo = new MutationObserver(() => {
      if (document.querySelector('[data-screen="candidates.html"]')) seen.push('candidates');
    });
    mo.observe(document.body, { childList: true, subtree: true });
    await view.go('/db-catalog');
    await view.go('/candidates');
    await act(async () => ctl.held[0]!(ok(f)));
    await flush();
    await act(async () => ctl.held[1]!(revoked));
    await waitFor(() => expect(location()).toBe('/login?from=%2Fcandidates&revoked=1'));
    mo.disconnect();
    expect(seen).toEqual([]);
  });

  it('[BH-_shell-059][TP113F-02][TP113F-06] 이동 때 확인이 500으로 실패 → 오류 화면 [다시 시도] — 캐시에 남은 오류가 아니라 이번 요청 결과로 판정해 한 번에 복구', async () => {
    const f = fakeAuth(meOf('tda'));
    const view = renderApp('/dict-history', f.responder);
    expect(await screen.findByRole('heading', { name: '표준 사전 변경 내역' })).toBeTruthy();
    f.state.meError = { status: 500, body: { code: 'internal', message: 'x' } };
    await view.go('/db-catalog');
    await waitFor(() => expect(location()).toBe('/error?code=500&from=%2Fdb-catalog'));
    const retry = await screen.findByRole('link', { name: '다시 시도' });
    f.state.meError = null;
    const before = meCalls(view.calls);
    const seen: string[] = [];
    const mo = new MutationObserver(() => seen.push(location() ?? ''));
    mo.observe(screen.getByTestId('location'), { childList: true, subtree: true, characterData: true });
    fireEvent.click(retry);
    await waitFor(() => expect(document.querySelector('[data-screen="db-catalog.html"]')).not.toBeNull());
    await flush();
    mo.disconnect();
    expect(location()).toBe('/db-catalog');
    expect(seen.filter((x) => x.startsWith('/error')), '새 응답 전에 오류 화면으로 되돌아가면 안 된다').toEqual([]);
    expect(meCalls(view.calls) - before, '[TP113F-06] 다시 시도 → 나 요청 1건').toBe(1);
  });

  it('[BH-_shell-059][TP113F-02][TP113F-06] 이동 때 네트워크 오류 → [다시 시도] — 한 번에 복구', async () => {
    const f = fakeAuth(meOf('tda'));
    let down = false;
    const responder: Responder = (url, init) => {
      if (down && url.endsWith('/api/v1/auth/me')) throw new TypeError('Failed to fetch');
      return f.responder(url, init);
    };
    const view = renderApp('/dict-history', responder);
    expect(await screen.findByRole('heading', { name: '표준 사전 변경 내역' })).toBeTruthy();
    down = true;
    await view.go('/db-catalog');
    await waitFor(() => expect(location()).toBe('/error?code=500&from=%2Fdb-catalog'));
    down = false;
    const retry = await screen.findByRole('link', { name: '다시 시도' });
    const before = meCalls(view.calls);
    fireEvent.click(retry);
    await waitFor(() => expect(document.querySelector('[data-screen="db-catalog.html"]')).not.toBeNull());
    await flush();
    await waitFor(() => expect(location()).toBe('/db-catalog'));
    expect(meCalls(view.calls) - before, '[TP113F-06] 다시 시도 → 나 요청 1건').toBe(1);
  });

  it('[BH-_shell-059][TP113F-03] 확인이 늦으면 본문 자리에 스켈레톤(목업 skel-ov) — 짧은 확인에서는 보이지 않는다(150ms 표시 지연)', async () => {
    const f = fakeAuth(meOf('tda'));
    const { ctl, responder } = heldMe(f);
    const view = renderApp('/dict-history', responder);
    expect(await screen.findByRole('heading', { name: '표준 사전 변경 내역' })).toBeTruthy();
    // 짧은 확인 — 스켈레톤이 한 번도 그려지지 않는다(깜빡임 없음)
    let flashed = false;
    const mo = new MutationObserver(() => {
      if (document.querySelector('#content .skel-ov')) flashed = true;
    });
    mo.observe(document.body, { childList: true, subtree: true });
    await view.go('/db-catalog');
    await waitFor(() => expect(document.querySelector('[data-screen="db-catalog.html"]')).not.toBeNull());
    mo.disconnect();
    expect(flashed, '짧은 확인에서 스켈레톤이 깜빡이면 안 된다').toBe(false);
    // 늦은 확인 — 표시 지연 뒤 스켈레톤, 셸(메뉴)은 그대로
    ctl.hold = true;
    await view.go('/candidates');
    expect(document.querySelector('#content .skel-ov')).toBeNull();
    await waitFor(() => expect(document.querySelector('#content .skel-ov')).not.toBeNull(), { timeout: 1000 });
    const ov = document.querySelector('#content .skel-ov')!;
    expect(ov.getAttribute('aria-hidden')).toBe('true');
    expect(ov.querySelectorAll('.skel-r').length).toBe(6);
    expect(ov.closest('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getByRole('navigation')).toBeTruthy();
    expect(document.querySelector('[data-screen="candidates.html"]')).toBeNull();
    await act(async () => ctl.held[0]!(ok(f)));
    await waitFor(() => expect(document.querySelector('[data-screen="candidates.html"]')).not.toBeNull());
    expect(document.querySelector('#content .skel-ov')).toBeNull();
  });
});
