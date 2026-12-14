// @vitest-environment jsdom
// T-P4-204 — 로그인 성공 뒤 시작 화면(목업 login.html 63줄 go(): dbm-start ‘결재함’ → approvals.html · ‘최근 업무 영역’ → model.html?area=<최근> 또는 model.html, 그 밖 → 홈).
// 안전한 from이 있으면 from이 먼저다. 시작 화면은 마이페이지 › 환경에서 고른다(BH-mypage-053).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, configure as tlConfigure, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { startPath } from '../src/pages/login/loginRules';

tlConfigure({ asyncUtilTimeout: 4000 });
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const PW = 'Login!pw1x';
const location = () => screen.getByTestId('location').textContent;
const type = (el: Element, v: string) => fireEvent.change(el, { target: { value: v } });

async function login(path: string, id: string) {
  const f = fakeAuth(null);
  f.login.push({ status: 200, body: { ok: true, pwChangeRequired: false }, me: meOf(id) });
  renderApp(path, f.responder);
  await screen.findByRole('heading', { name: '로그인' });
  type(screen.getByLabelText('ID'), id);
  type(screen.getByLabelText('비밀번호'), PW);
  fireEvent.click(screen.getByRole('button', { name: '로그인' }));
}

describe('startPath — 시작 화면 설정 → 주소', () => {
  it('[BH-login-041] 결재함 → /approvals', () => expect(startPath('approvals', 'a1')).toBe('/approvals'));
  it('[BH-login-038] 최근 업무 영역 — 있으면 /model?area=<영역>(인코딩), 없으면 /model', () => {
    expect(startPath('recent', 'a 1&x')).toBe('/model?area=a%201%26x');
    expect(startPath('recent', '')).toBe('/model');
  });
  it('홈(또는 저장 없음) → /', () => {
    expect(startPath('home', 'a1')).toBe('/');
  });
});

describe('로그인 성공 뒤 이동', () => {
  it('[BH-login-041] from 없음 · 시작 화면 = 결재함 → /approvals', async () => {
    localStorage.setItem('neodb-start', 'approvals');
    await login('/login', 'tda');
    await waitFor(() => expect(location()).toBe('/approvals'));
  });

  it('[BH-login-038] from 없음 · 시작 화면 = 최근 업무 영역 — 그 사람이 마지막에 연 영역', async () => {
    localStorage.setItem('neodb-start', 'recent');
    localStorage.setItem('neodb-tree3-tmod', JSON.stringify({ area: 'a7' }));
    localStorage.setItem('neodb-tree3-tda', JSON.stringify({ area: 'a9' }));
    await login('/login', 'tmod');
    await waitFor(() => expect(location()).toBe('/model?area=a7'));
  });

  it('[BH-login-038] 최근 영역이 없으면 /model', async () => {
    localStorage.setItem('neodb-start', 'recent');
    await login('/login', 'tmod');
    await waitFor(() => expect(location()).toBe('/model'));
  });

  it('안전한 from이 있으면 시작 화면보다 from', async () => {
    localStorage.setItem('neodb-start', 'approvals');
    await login('/login?from=%2Fdictionary', 'tda');
    await waitFor(() => expect(location()).toBe('/dictionary'));
  });
});
