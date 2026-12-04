// @vitest-environment jsdom
// 세션 확인(SessionGate) — 임시 비밀번호 세션 차단(R-05 · 설계 §13.6 변경 전용 세션), 401 → 로그인(만료 · 회수 배너), 403 · 500 → 오류 화면.
// F-159: 모델 트리 접힘 저장값을 사용자가 바뀌면 다시 읽는다.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, renderHook, screen, waitFor } from '@testing-library/react';
import { renderApp } from './render';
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
    renderApp('/model?area=rq', f.responder);
    await waitFor(() => expect(location()).toBe('/login?from=%2Fmodel%3Farea%3Drq&expired=1'));
    expect(document.querySelector('#lg-banner b')?.textContent).toBe('모델');
  });

  it('[BH-login-006] 401 SESSION_REVOKED → revoked=1', async () => {
    const f = fakeAuth(null);
    f.state.meError = { status: 401, body: { code: 'SESSION_REVOKED', message: 'x' } };
    renderApp('/', f.responder);
    await waitFor(() => expect(location()).toBe('/login?from=%2F&revoked=1'));
  });

  it('지금 서버의 401 unauthenticated(소문자)는 돌아갈 주소만 — 만료 배너 없음(F-138 뒤에 나온다)', async () => {
    renderApp('/dictionary', fakeAuth(null).responder);
    await waitFor(() => expect(location()).toBe('/login?from=%2Fdictionary'));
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
      renderApp('/model?area=rq', f.responder);
      await waitFor(() => expect(location()).toBe('/error?code=500&from=%2Fmodel%3Farea%3Drq'));
      expect(await screen.findByRole('heading', { name: '요청을 처리하지 못했습니다' })).toBeTruthy();
      cleanup();
    }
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
    const view = renderApp('/dictionary', f.responder);
    expect(await screen.findByRole('heading', { name: '표준 사전 통합 검색' })).toBeTruthy();
    const base = meCalls(view.calls);
    expect(base).toBe(1);
    await view.go('/model');
    await waitFor(() => expect(document.querySelector('[data-screen="model.html"]')).not.toBeNull());
    expect(meCalls(view.calls)).toBe(base + 1);
    // 같은 화면 안 탭(검색) · 같은 경로 — 다시 묻지 않는다
    await view.go('/model?area=rq');
    await view.go('/model?area=rq#x');
    await view.go('/model');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(meCalls(view.calls)).toBe(base + 1);
  });

  it('[BH-_shell-059] 회수된 세션(401 SESSION_REVOKED) — 메뉴로 다른 화면을 열면 그 화면을 그리지 않고 /login?revoked=1로', async () => {
    const f = fakeAuth(meOf('tda'));
    const view = renderApp('/dictionary', f.responder);
    expect(await screen.findByRole('heading', { name: '표준 사전 통합 검색' })).toBeTruthy();
    f.state.meError = { status: 401, body: { code: 'SESSION_REVOKED', message: 'x' } };
    const seen: string[] = [];
    const mo = new MutationObserver(() => {
      if (document.querySelector('[data-screen="model.html"]')) seen.push('model');
    });
    mo.observe(document.body, { childList: true, subtree: true });
    await view.go('/model');
    await waitFor(() => expect(location()).toBe('/login?from=%2Fmodel&revoked=1'));
    mo.disconnect();
    expect(seen, '확인 중 새 화면 내용을 그리면 안 된다').toEqual([]);
    noShell();
  });
});
