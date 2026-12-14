// @vitest-environment jsdom
// 로그인(SC-56) — 목업 login.html. 계약: authLogin · authChangePassword · authGetMe(@neodb/api-client).
// 비밀번호는 로그인 화면의 ref(TransientSecret)에만 잠깐 — 성공 · 실패로 로그인 폼 복귀 · 화면 떠남에서 지운다(조정자 판정 2026-12-03).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { fakeAuth, lowerUnauth, sentTo, type FakeAuth } from './authServer';
import { meOf } from './fixtures';
import { ME_QUERY_KEY } from '../src/session/SessionGate';
import { TransientSecret } from '../src/session/transientSecret';

const FAIL = 'ID 또는 비밀번호가 맞지 않습니다. 계속 틀리면 계정이 잠길 수 있습니다';
const LOGIN_PW = 'Login!pw1x';
const NEW_PW = 'Fresh!pw2y';

// F-612(T-P3-020): 기다림 상한 — testing-library 기본 1초는 전체 vitest 부하(동시 3 ~ 4 · 다른 worktree)에서 포커스 effect가 늦게 와 BH-login-010이 한 번 실패했다.
//   단언은 그대로 두고 기다리는 시간만 늘린다(dict-grid-fix2와 같은 4초 — 시험 시간 제한 20초 안).
configure({ asyncUtilTimeout: 4000 });

const location = () => screen.getByTestId('location').textContent;
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const idBox = () => screen.getByLabelText<HTMLInputElement>('ID');
const pwBox = () => screen.getByLabelText<HTMLInputElement>('비밀번호');
const n1Box = () => screen.getByLabelText<HTMLInputElement>('새 비밀번호');
const n2Box = () => screen.getByLabelText<HTMLInputElement>('새 비밀번호 확인');
const type = (el: HTMLInputElement, v: string) => fireEvent.change(el, { target: { value: v } });
const submitLogin = (id: string, pw: string) => {
  type(idBox(), id);
  type(pwBox(), pw);
  fireEvent.click(screen.getByRole('button', { name: '로그인' }));
};
const submitChange = (n1: string, n2: string) => {
  type(n1Box(), n1);
  type(n2Box(), n2);
  fireEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸고 계속' }));
};
const loginErr = () => $('#lg-err');
const changeErr = () => $('#lg-cerr');

/** 화면에 남은 저장소 · 캐시 · 주소에 비밀번호가 없다 */
function expectNoPasswordLeft(view: ReturnType<typeof renderApp>, ...pws: string[]) {
  const dump = [
    JSON.stringify({ ...localStorage }),
    JSON.stringify({ ...sessionStorage }),
    JSON.stringify(view.queryClient.getQueryCache().getAll().map((q) => q.state.data ?? null)),
    location() ?? '',
  ].join('\n');
  for (const pw of pws) expect(dump).not.toContain(pw);
}

let setSpy: ReturnType<typeof vi.spyOn>;
/** 로그인 화면이 만든 임시 보관 상자(처음 set된 인스턴스) */
const holder = () => setSpy.mock.contexts[0] as TransientSecret | undefined;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  setSpy = vi.spyOn(TransientSecret.prototype, 'set');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('로그인 화면 — 처음', () => {
  it('[SC-56][BH-login-001] 셸 없이 로고 · 제목 · 안내 · 칸 · [로그인], ID 칸에 포커스', async () => {
    renderApp('/login', fakeAuth(null).responder);
    const h1 = await screen.findByRole('heading', { level: 1, name: '로그인' });
    expect($('#app').className).toBe('bare');
    expect(screen.queryByRole('button', { name: /사용자 메뉴/ })).toBeNull();
    expect(h1.closest('main')?.className).toBe('lg');
    expect($('.lg .brand').textContent).toBe('NeoDB 한국데이터진흥원');
    expect($('#lg-sub').textContent).toBe('ID와 비밀번호를 입력하세요.');
    expect(document.activeElement).toBe(idBox());
    expect(document.title).toBe('로그인 · NeoDB');
    expect($('#lg-err').getAttribute('role')).toBe('alert');
    expect($<HTMLFormElement>('#lg-change').hidden).toBe(true);
  });

  it('[BH-login-003] 잠금 안내 — 기본값 5번 · 10분(목업 68줄)', async () => {
    renderApp('/login', fakeAuth(null).responder);
    await screen.findByRole('heading', { name: '로그인' });
    expect($('#lg-help').textContent).toBe('비밀번호를 5번 틀리면 10분 동안 잠깁니다. 비밀번호를 잊었으면 관리자에게 초기화를 요청하세요(내선 1234).');
  });

  it('[BH-login-021] 자체 로그인만(local) — SSO 버튼 · 비상 로그인이 없다', async () => {
    renderApp('/login', fakeAuth(null).responder);
    await screen.findByRole('heading', { name: '로그인' });
    expect(screen.queryByRole('button', { name: /SSO/ })).toBeNull();
    expect($('#lg-sso').childElementCount).toBe(0);
  });

  it('칸 속성 — 목업 31 · 32줄(자동 완성 · 대문자 · 맞춤법), 비밀번호는 type=password', async () => {
    renderApp('/login', fakeAuth(null).responder);
    await screen.findByRole('heading', { name: '로그인' });
    expect(idBox().getAttribute('autocomplete')).toBe('username');
    expect(idBox().getAttribute('autocapitalize')).toBe('off');
    expect(idBox().getAttribute('spellcheck')).toBe('false');
    expect(pwBox().type).toBe('password');
    expect(pwBox().getAttribute('autocomplete')).toBe('current-password');
  });
});

describe('로그인 — 입력 검사 · 실패', () => {
  it('[BH-login-008] ID를 비우면 ‘ID를 입력하세요’, ID 칸 aria-invalid · aria-describedby · 포커스, 요청 없음', async () => {
    const f = fakeAuth(null);
    renderApp('/login', f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('   ', LOGIN_PW);
    expect(loginErr().textContent).toBe('ID를 입력하세요');
    expect(idBox().getAttribute('aria-invalid')).toBe('true');
    expect(idBox().getAttribute('aria-describedby')).toBe('lg-err');
    expect(document.activeElement).toBe(idBox());
    expect(sentTo(f, '/auth/login')).toHaveLength(0);
  });

  it('[BH-login-009] 비밀번호를 비우면 ‘비밀번호를 입력하세요’, 비밀번호 칸 포커스', async () => {
    const f = fakeAuth(null);
    renderApp('/login', f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('tadm', '');
    expect(loginErr().textContent).toBe('비밀번호를 입력하세요');
    expect(pwBox().getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(pwBox());
    expect(sentTo(f, '/auth/login')).toHaveLength(0);
  });

  it('다시 제출하면 지난 오류 · aria-invalid를 지운다(목업 76줄)', async () => {
    renderApp('/login', fakeAuth(null).responder);
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('', '');
    expect(idBox().getAttribute('aria-invalid')).toBe('true');
    submitLogin('tadm', '');
    expect(idBox().getAttribute('aria-invalid')).toBeNull();
    expect(loginErr().textContent).toBe('비밀번호를 입력하세요');
  });

  it('[BH-login-010] 틀린 비밀번호(domain code) — 목업 전체 문구, 비밀번호 칸 표시 · 포커스 · 비움, ID는 앞뒤 공백 제거 · 소문자로 보냄', async () => {
    const f = fakeAuth(null);
    f.login.push({ status: 401, body: { code: 'AUTH_INVALID_CREDENTIALS', message: 'ID 또는 비밀번호가 맞지 않습니다' } });
    const view = renderApp('/login', f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('  TADM ', LOGIN_PW);
    // 문구 · 칸 표시 · 포커스(다음 그리기 뒤 effect) · 비움은 한 번의 그리기에 함께 오지 않을 수 있다 — 부하에서도 결정적이도록 모두 waitFor 안에서(F-786)
    await waitFor(() => {
      expect(loginErr().textContent).toBe(FAIL);
      expect(pwBox().getAttribute('aria-invalid')).toBe('true');
      expect(pwBox().getAttribute('aria-describedby')).toBe('lg-err');
      expect(document.activeElement).toBe(pwBox());
      expect(pwBox().value).toBe('');
    });
    expect(sentTo(f, '/auth/login')[0]!.body).toEqual({ id: 'tadm', password: LOGIN_PW });
    expect(location()).toBe('/login');
    expectNoPasswordLeft(view, LOGIN_PW);
  });

  it('[BH-login-010] 없는 ID · 중지 · 잠김도 지금 서버(소문자 unauthenticated)로는 같은 문구 — 화면이 계정 상태를 추측하지 않는다', async () => {
    const f = fakeAuth(null);
    f.login.push(lowerUnauth('사용이 중지된 계정입니다. 관리자에게 문의하세요'));
    renderApp('/login', f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('nobody', LOGIN_PW);
    // 문구와 칸 표시가 한 번의 그리기에 함께 오지 않을 수 있다 — 둘 다 waitFor 안에서(F-612)
    await waitFor(() => {
      expect(loginErr().textContent).toBe(FAIL);
      expect(pwBox().getAttribute('aria-invalid')).toBe('true');
    });
  });

  it('[BH-login-013] 중지 계정(domain code)은 계정 상태 문구 — 칸 표시 없음', async () => {
    const f = fakeAuth(null);
    f.login.push({ status: 401, body: { code: 'AUTH_ACCOUNT_STOPPED', message: '사용이 중지된 계정입니다. 관리자에게 문의하세요' } });
    renderApp('/login', f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('tstop', LOGIN_PW);
    await waitFor(() => expect(loginErr().textContent).toBe('사용이 중지된 계정입니다. 관리자에게 문의하세요'));
    expect(pwBox().getAttribute('aria-invalid')).toBeNull();
    expect(idBox().getAttribute('aria-invalid')).toBeNull();
  });

  it('[BH-login-011] 다섯 번째 실패 뒤 잠김(domain code)은 남은 분이 든 문구', async () => {
    const f = fakeAuth(null);
    for (let i = 0; i < 4; i++) f.login.push({ status: 401, body: { code: 'AUTH_INVALID_CREDENTIALS', message: 'x' } });
    f.login.push({ status: 401, body: { code: 'AUTH_ACCOUNT_LOCKED', message: 'x', detail: { minutes: 10 } } });
    renderApp('/login', f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    for (let i = 0; i < 4; i++) {
      submitLogin('tmod', `wrong-${i}`);
      await waitFor(() => expect(sentTo(f, '/auth/login')).toHaveLength(i + 1));
      await waitFor(() => expect(screen.getByRole('button', { name: '로그인' }).getAttribute('aria-busy')).toBeNull());
      expect(loginErr().textContent).toBe(FAIL);
    }
    submitLogin('tmod', 'wrong-5');
    await waitFor(() => expect(loginErr().textContent).toBe('비밀번호를 여러 번 틀려 계정이 잠겼습니다. 10분 뒤 다시 시도하거나 관리자에게 잠금 해제를 요청하세요'));
  });

  it('네트워크 실패는 §11.2 실패 문구(‘로그인하지 않았습니다…’)', async () => {
    const f = fakeAuth(null);
    f.login.push('network');
    renderApp('/login', f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('tadm', LOGIN_PW);
    await waitFor(() => expect(loginErr().textContent).toBe('로그인하지 않았습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요'));
  });

  it('요청 중에는 [로그인]이 aria-busy이고 또 눌러도 한 번만 보낸다', async () => {
    const f = fakeAuth(null);
    f.login.push({ status: 401, body: { code: 'AUTH_INVALID_CREDENTIALS', message: 'x' } });
    renderApp('/login', f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('tadm', LOGIN_PW);
    const btn = screen.getByRole('button', { name: '로그인' });
    expect(btn.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(btn);
    await waitFor(() => expect(loginErr().textContent).toBe(FAIL));
    expect(sentTo(f, '/auth/login')).toHaveLength(1);
    expect(btn.getAttribute('aria-busy')).toBeNull();
  });
});

describe('로그인 성공 · 돌아갈 주소', () => {
  it('[BH-login-040] 성공하고 from이 없으면 홈(/)으로 — 셸 · 내 메뉴', async () => {
    const f = fakeAuth(null);
    f.login.push({ status: 200, body: { ok: true, pwChangeRequired: false }, me: meOf('tadm') });
    const view = renderApp('/login', f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('tadm', LOGIN_PW);
    await waitFor(() => expect(location()).toBe('/'));
    expect(await screen.findByRole('button', { name: '사용자 메뉴 · 시험 Admin' })).toBeTruthy();
    expectNoPasswordLeft(view, LOGIN_PW);
  });

  it('로그인 화면을 떠나면 브라우저 제목을 들어오기 전 값으로 되돌린다(‘로그인’이 다른 화면에 남지 않게)', async () => {
    document.title = 'NeoDB';
    const f = fakeAuth(null);
    f.login.push({ status: 200, body: { ok: true, pwChangeRequired: false }, me: meOf('tadm') });
    renderApp('/login', f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    expect(document.title).toBe('로그인 · NeoDB');
    submitLogin('tadm', LOGIN_PW);
    await screen.findByRole('button', { name: '사용자 메뉴 · 시험 Admin' });
    expect(document.title).toBe('NeoDB');
  });

  it('[BH-login-018] 세션 만료 배너 — 돌아갈 화면 이름, 로그인하면 원래 주소로', async () => {
    const f = fakeAuth(null);
    f.login.push({ status: 200, body: { ok: true, pwChangeRequired: false }, me: meOf('tmod') });
    renderApp(`/login?from=${encodeURIComponent('/model?area=rq')}&expired=1`, f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    expect($('#lg-banner').textContent).toBe(
      '세션이 만료됐습니다. 편집 중이던 내용은 이 브라우저에 보관돼 있고, 로그인하면 모델 화면으로 돌아가 이어서 작업합니다.',
    );
    expect($('#lg-banner .banner').className).toBe('banner info u-mb-12');
    submitLogin('tmod', LOGIN_PW);
    await waitFor(() => expect(location()).toBe('/model?area=rq'));
  });

  it('[BH-login-007] 바깥 from(https://evil.example)은 무시 — 배너는 ‘홈’, 로그인 뒤 /', async () => {
    const f = fakeAuth(null);
    f.login.push({ status: 200, body: { ok: true, pwChangeRequired: false }, me: meOf('tadm') });
    renderApp('/login?from=https%3A%2F%2Fevil.example&expired=1', f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    expect($('#lg-banner b').textContent).toBe('홈');
    submitLogin('tadm', LOGIN_PW);
    await waitFor(() => expect(location()).toBe('/'));
  });

  it('[BH-login-007] 프로토콜 상대(//evil) · 로그인 화면 자신도 무시', async () => {
    const f = fakeAuth(null);
    f.login.push({ status: 200, body: { ok: true, pwChangeRequired: false }, me: meOf('tadm') });
    renderApp(`/login?from=${encodeURIComponent('//evil.example/x')}`, f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('tadm', LOGIN_PW);
    await waitFor(() => expect(location()).toBe('/'));
  });

  it('[BH-login-005] 화면 이름은 글자로만 — from에 마크업이 있어도 요소가 생기지 않는다', async () => {
    renderApp(`/login?from=${encodeURIComponent('/<img src=x onerror=alert(1)>')}&expired=1`, fakeAuth(null).responder);
    await screen.findByRole('heading', { name: '로그인' });
    expect(document.querySelector('#lg-banner img')).toBeNull();
    expect($('#lg-banner b').textContent).toBe('홈');
  });

  it('[BH-login-006] ?revoked=1 — 회수 안내 배너', async () => {
    renderApp('/login?revoked=1', fakeAuth(null).responder);
    await screen.findByRole('heading', { name: '로그인' });
    expect($('#lg-banner').textContent).toBe('계정 상태나 비밀번호가 바뀌어 로그아웃됐습니다. 다시 로그인하세요.');
  });

  it('[BH-login-037] revoked가 fail · expired와 함께 있으면 회수 배너 하나만', async () => {
    renderApp('/login?revoked=1&fail=1&expired=1', fakeAuth(null).responder);
    await screen.findByRole('heading', { name: '로그인' });
    expect(document.querySelectorAll('#lg-banner .banner')).toHaveLength(1);
    expect($('#lg-banner').textContent).toBe('계정 상태나 비밀번호가 바뀌어 로그아웃됐습니다. 다시 로그인하세요.');
  });

  it('[BH-login-039][BH-login-004] fail이 expired보다 먼저 — SSO 실패 빨간 배너(오류 ID 값은 계약에 없어 그리지 않음)', async () => {
    renderApp('/login?fail=1&expired=1', fakeAuth(null).responder);
    await screen.findByRole('heading', { name: '로그인' });
    expect($('#lg-banner .banner').className).toBe('banner danger u-mb-12');
    expect($('#lg-banner').textContent).toBe('SSO 인증에 실패했습니다. 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요.');
  });

  it('[F-159] 로그인 성공은 이전 사용자의 나(me) 캐시를 지운다 — 임시 비밀번호 세션 뒤 다른 계정으로 로그인하면 그 계정의 셸', async () => {
    const f = fakeAuth(meOf('tdatmp'));
    f.login.push({ status: 200, body: { ok: true, pwChangeRequired: false }, me: meOf('tmod') });
    const view = renderApp('/', f.responder);
    await waitFor(() => expect(location()).toBe('/login?from=%2F'));
    // 로그인 화면에 오면 이전 세션(tdatmp)의 캐시를 버린다(TP108-01)
    await waitFor(() => expect(view.queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined());
    submitLogin('tmod', LOGIN_PW);
    expect(await screen.findByRole('button', { name: '사용자 메뉴 · 시험 모델러(외주)' })).toBeTruthy();
    await waitFor(() => expect(location()).toBe('/'));
  });
});

describe('임시 비밀번호 변경 단계', () => {
  /** tdatmp로 로그인해 변경 단계를 연다 */
  async function openChange(f: FakeAuth, path = '/login') {
    f.login.push({ status: 200, body: { ok: true, pwChangeRequired: true }, me: meOf('tdatmp') });
    const view = renderApp(path, f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('tdatmp', LOGIN_PW);
    await waitFor(() => expect($<HTMLFormElement>('#lg-change').hidden).toBe(false));
    return view;
  }

  it('[BH-login-028][BH-login-030] 로그인 폼을 숨기고 변경 폼 — 경고 · 규칙 안내 · 새 비밀번호 칸 포커스', async () => {
    const view = await openChange(fakeAuth(null));
    expect($<HTMLFormElement>('#lg-form').hidden).toBe(true);
    expect($('#lg-change-why').textContent).toBe('임시 비밀번호로 로그인했습니다. 새 비밀번호를 정해야 계속할 수 있습니다.');
    expect($('#lg-change .banner').className).toBe('banner warning u-mb-12');
    expect($('#lg-rule').textContent).toBe('9자 이상 · 영문 · 숫자 · 특수문자(!@#$ 등, 공백 불가) · ID 미포함 · 같은 문자 3번 연속 금지 · 이전 비밀번호와 달라야 합니다');
    // 포커스는 변경 폼이 그려진 뒤 effect가 옮긴다 — 로그인 응답(비동기)으로 생긴 그리기라 effect가 다음 틱에 돌 수 있다(관문 부하에서 hidden 확인 직후 아직 ID 칸, G6 1회차)
    await waitFor(() => expect(document.activeElement).toBe(n1Box()));
    expect(n1Box().getAttribute('autocomplete')).toBe('new-password');
    expect(n2Box().getAttribute('autocomplete')).toBe('new-password');
    expect(n1Box().type).toBe('password');
    expect(location()).toBe('/login');
    expect(holder()?.get()).toBe(LOGIN_PW);
    expect(pwBox().value).toBe('');
    expectNoPasswordLeft(view, LOGIN_PW);
  });

  it('[BH-login-031] 규칙에 맞지 않으면 ‘비밀번호 규칙: …’, 새 비밀번호 칸 포커스 · 설명 연결, 요청 없음', async () => {
    const f = fakeAuth(null);
    await openChange(f);
    submitChange('short1', 'short1');
    expect(changeErr().textContent).toBe('비밀번호 규칙: 9자 이상 · 특수문자(!@#$ 등) 포함');
    expect(document.activeElement).toBe(n1Box());
    expect(n1Box().getAttribute('aria-describedby')).toBe('lg-cerr');
    expect(changeErr().getAttribute('role')).toBe('alert');
    expect(sentTo(f, '/auth/password')).toHaveLength(0);
  });

  it('[BH-login-032] 로그인한 비밀번호와 같으면 ‘이전 비밀번호와 같습니다’', async () => {
    const f = fakeAuth(null);
    await openChange(f);
    submitChange(LOGIN_PW, LOGIN_PW);
    expect(changeErr().textContent).toBe('이전 비밀번호와 같습니다');
    expect(document.activeElement).toBe(n1Box());
    expect(sentTo(f, '/auth/password')).toHaveLength(0);
  });

  it('[BH-login-033] 확인이 다르면 ‘비밀번호가 서로 다릅니다’, 확인 칸 포커스', async () => {
    const f = fakeAuth(null);
    await openChange(f);
    submitChange(NEW_PW, `${NEW_PW}z`);
    expect(changeErr().textContent).toBe('비밀번호가 서로 다릅니다');
    expect(document.activeElement).toBe(n2Box());
    expect(n2Box().getAttribute('aria-describedby')).toBe('lg-cerr');
    expect(sentTo(f, '/auth/password')).toHaveLength(0);
  });

  it('[BH-login-035] 성공 — 지금 비밀번호(로그인한 값)와 새 비밀번호를 보내고, 나를 다시 읽어 돌아갈 주소로 · 보관값 지움', async () => {
    const f = fakeAuth(null);
    f.password.push({ status: 200, body: { ok: true }, me: meOf('tda') });
    const view = await openChange(f, `/login?from=${encodeURIComponent('/approvals')}`);
    submitChange(NEW_PW, NEW_PW);
    await waitFor(() => expect(location()).toBe('/approvals'));
    expect(sentTo(f, '/auth/password')[0]!.body).toEqual({ current: LOGIN_PW, next: NEW_PW });
    expect(await screen.findByRole('button', { name: '사용자 메뉴 · 시험 DA' })).toBeTruthy();
    expect(holder()?.get()).toBeNull();
    expectNoPasswordLeft(view, LOGIN_PW, NEW_PW);
  });

  it('[BH-login-035] 성공 — 다음 화면(홈)에 토스트 ‘비밀번호를 바꿨습니다’(목업 106줄 flash · success) — 이동 뒤에 보이고, 다시 그리기 · 같은 화면 다시 열기에서 또 뜨지 않는다', async () => {
    const f = fakeAuth(null);
    f.password.push({ status: 200, body: { ok: true }, me: meOf('tda') });
    const view = await openChange(f);
    submitChange(NEW_PW, NEW_PW);
    await waitFor(() => expect(location()).toBe('/'));
    const t = await screen.findByText('비밀번호를 바꿨습니다');
    expect(t.closest('.toast')?.getAttribute('role')).toBe('status');
    expect(t.closest('#toasts')).not.toBeNull();
    // 이동 상태(flash)는 한 번만 — 소비한 뒤 지운다(새로 고침 · 뒤로 가기에서 다시 뜨지 않게)
    expect(view.router.state.location.state?.flash).toBeUndefined();
    expect(screen.getAllByText('비밀번호를 바꿨습니다')).toHaveLength(1);
  });

  it('[BH-login-035][TP113F-04] 변경 성공 토스트는 도착한 화면(홈)에서만 — 다른 화면으로 가면 닫히고, 뒤로 가기 · 새로 고침에서 다시 뜨지 않는다', async () => {
    const f = fakeAuth(null);
    f.password.push({ status: 200, body: { ok: true }, me: meOf('tda') });
    const view = await openChange(f);
    submitChange(NEW_PW, NEW_PW);
    await waitFor(() => expect(location()).toBe('/'));
    expect(await screen.findByText('비밀번호를 바꿨습니다')).toBeTruthy();
    // 4초 안에 다른 화면으로 — 그 화면에는 보이지 않는다
    await view.go('/dict-history');
    expect(await screen.findByRole('heading', { name: '표준 사전 변경 내역' })).toBeTruthy();
    expect(screen.queryByText('비밀번호를 바꿨습니다')).toBeNull();
    // 뒤로 가기(history 이동)로 도착 화면에 돌아와도 다시 뜨지 않는다
    await view.go(-1);
    await waitFor(() => expect(location()).toBe('/'));
    await screen.findByRole('button', { name: '사용자 메뉴 · 시험 DA' });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 150));
    });
    expect(screen.queryByText('비밀번호를 바꿨습니다')).toBeNull();
    // 새로 고침 — 같은 history 항목(상태 포함)을 새 앱으로 다시 연다
    const at = view.router.state.location;
    cleanup();
    renderApp({ pathname: at.pathname, search: at.search, hash: at.hash, state: at.state }, f.responder);
    await screen.findByRole('button', { name: '사용자 메뉴 · 시험 DA' });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 150));
    });
    expect(screen.queryByText('비밀번호를 바꿨습니다')).toBeNull();
  });

  it('[BH-login-034] 그사이 계정 상태가 바뀜(지금 서버: 401 unauthenticated) — 로그인 폼으로 + ‘계정 상태가 바뀌었습니다…’ · 보관값 지움', async () => {
    const f = fakeAuth(null);
    f.password.push(lowerUnauth());
    await openChange(f);
    submitChange(NEW_PW, NEW_PW);
    await waitFor(() => expect($<HTMLFormElement>('#lg-form').hidden).toBe(false));
    expect($<HTMLFormElement>('#lg-change').hidden).toBe(true);
    expect(loginErr().textContent).toBe('계정 상태가 바뀌었습니다. 처음부터 다시 로그인하세요');
    expect(holder()?.get()).toBeNull();
    expect(n1Box().value).toBe('');
    expect(n2Box().value).toBe('');
  });

  it('[BH-login-034] 지금 비밀번호 불일치(domain AUTH_PASSWORD_MISMATCH)도 로그인 폼으로', async () => {
    const f = fakeAuth(null);
    f.password.push({ status: 400, body: { code: 'AUTH_PASSWORD_MISMATCH', message: 'x', field: 'current' } });
    await openChange(f);
    submitChange(NEW_PW, NEW_PW);
    await waitFor(() => expect(loginErr().textContent).toBe('계정 상태가 바뀌었습니다. 처음부터 다시 로그인하세요'));
  });

  it('[BH-login-016] 변경 중 임시 비밀번호 기한 만료(domain)는 로그인 폼으로 + 목업 92줄 문구', async () => {
    const f = fakeAuth(null);
    f.password.push({ status: 401, body: { code: 'AUTH_TEMP_PASSWORD_EXPIRED', message: 'x' } });
    await openChange(f);
    submitChange(NEW_PW, NEW_PW);
    await waitFor(() => expect(loginErr().textContent).toBe('임시 비밀번호의 사용 기한(24시간)이 지났습니다. 관리자에게 다시 발급을 요청하세요'));
    expect(holder()?.get()).toBeNull();
  });

  it('[BH-login-031] 서버 규칙 위반(소문자 weak_password)은 변경 폼에 남아 화면 규칙 문구 · 칸 비움 · 보관값 유지', async () => {
    const f = fakeAuth(null);
    f.password.push({ status: 400, body: { code: 'weak_password', message: 'x', field: 'next' } });
    await openChange(f);
    submitChange(NEW_PW, NEW_PW);
    await waitFor(() => expect(changeErr().textContent).toBe('비밀번호 규칙: 9자 이상 · 영문 · 숫자 · 특수문자(!@#$ 등, 공백 불가) · ID 미포함 · 같은 문자 3번 연속 금지 · 이전 비밀번호와 달라야 합니다'));
    expect($<HTMLFormElement>('#lg-change').hidden).toBe(false);
    expect(n1Box().value).toBe('');
    expect(n2Box().value).toBe('');
    expect(document.activeElement).toBe(n1Box());
    expect(holder()?.get()).toBe(LOGIN_PW);
  });

  it('변경 요청 중에는 버튼이 aria-busy이고 또 눌러도 한 번만', async () => {
    const f = fakeAuth(null);
    f.password.push({ status: 400, body: { code: 'AUTH_PASSWORD_SAME', message: 'x' } });
    await openChange(f);
    submitChange(NEW_PW, NEW_PW);
    const btn = screen.getByRole('button', { name: '비밀번호 바꾸고 계속' });
    expect(btn.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(btn);
    await waitFor(() => expect(changeErr().textContent).toBe('이전 비밀번호와 같습니다'));
    expect(sentTo(f, '/auth/password')).toHaveLength(1);
  });

  it('변경 단계에서 화면을 떠나면(unmount) 보관값을 지운다', async () => {
    const view = await openChange(fakeAuth(null));
    expect(holder()?.get()).toBe(LOGIN_PW);
    view.unmount();
    expect(holder()?.get()).toBeNull();
  });
});

// ── 수정 1(리뷰 TP108-01 ~ 03) ──────────────────────────────────────────────

const A_NAME = meOf('tadm').name;
const noShell = () => {
  expect(screen.queryByRole('button', { name: /사용자 메뉴/ })).toBeNull();
  expect(screen.queryByRole('navigation')).toBeNull();
};

/** 지켜보는 동안 문서에 needle이 한 번이라도 나타났는지 — 곧바로 사라지는 중간 그리기도 잡는다(MutationObserver의 추가된 노드 · 속성 · 글자) */
function watchDom(needle: string) {
  const hits: string[] = [];
  const look = (s: string | null | undefined) => {
    if (s?.includes(needle)) hits.push(s.slice(0, 160));
  };
  const read = (rs: MutationRecord[]) => {
    for (const r of rs) {
      r.addedNodes.forEach((n) => look(n instanceof Element ? n.outerHTML : n.textContent));
      if (r.type === 'characterData') look(r.target.textContent);
      if (r.type === 'attributes' && r.target instanceof Element && r.attributeName) look(r.target.getAttribute(r.attributeName));
    }
  };
  const mo = new MutationObserver(read);
  mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  /** 멈추고 지금까지 잡은 것 — 남은 기록과 지금 문서도 본다 */
  return () => {
    read(mo.takeRecords());
    mo.disconnect();
    look(document.body.outerHTML);
    return hits;
  };
}

/** 이전 계정(tadm)의 셸이 그려진 상태 — 나(me) 캐시에 tadm이 남는다 */
async function previousAccountShell() {
  const f = fakeAuth(meOf('tadm'));
  const view = renderApp('/', f.responder);
  expect(await screen.findByRole('button', { name: `사용자 메뉴 · ${A_NAME}` })).toBeTruthy();
  expect((view.queryClient.getQueryData(ME_QUERY_KEY) as { id: string }).id).toBe('tadm');
  return { f, view };
}

/** 임시 비밀번호 계정으로 로그인해 변경 단계까지 */
async function tempLogin(f: FakeAuth) {
  f.login.push({ status: 200, body: { ok: true, pwChangeRequired: true }, me: meOf('tdatmp') });
  submitLogin('tdatmp', LOGIN_PW);
  await waitFor(() => expect($<HTMLFormElement>('#lg-change').hidden).toBe(false));
}

describe('이전 계정 캐시 — 리뷰 TP108-01(R-05)', () => {
  it('[R-05] 이전 계정 캐시가 남은 채 임시 비밀번호로 로그인하고 보호 주소를 열어도 이전 계정 셸 · 이름이 한 번도 그려지지 않는다', async () => {
    const { f, view } = await previousAccountShell();
    // 세션 만료 안내 → [다시 로그인하고 이어서 작업] — 앱 안 이동이라 캐시가 남는다
    view.go(`/error?code=expired&from=${encodeURIComponent('/model')}`);
    fireEvent.click(await screen.findByRole('link', { name: '다시 로그인하고 이어서 작업' }));
    await waitFor(() => expect(location()).toBe('/login?expired=1&from=%2Fmodel'));
    const seen = watchDom(A_NAME);
    await tempLogin(f);
    expect(view.queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined();
    view.go('/approvals');
    await waitFor(() => expect(location()).toBe('/login?from=%2Fapprovals'));
    noShell();
    expect(seen()).toEqual([]);
  });

  it('[R-05] 임시 비밀번호로 로그인한 뒤 뒤로 가기로 보호 화면에 돌아가도 이전 계정 셸 · 이름이 한 번도 그려지지 않는다', async () => {
    const { f, view } = await previousAccountShell();
    view.go('/login');
    await screen.findByRole('heading', { name: '로그인' });
    const seen = watchDom(A_NAME);
    await tempLogin(f);
    view.go(-1);
    await waitFor(() => expect(location()).toBe('/login?from=%2F'));
    noShell();
    expect(seen()).toEqual([]);
  });

  it('[R-05] 임시 비밀번호 로그인 성공 순간에 인증 · 나 캐시를 비운다 — 로그인 화면에 있는 동안 캐시가 다시 찼어도', async () => {
    const f = fakeAuth(null);
    const view = renderApp('/login', f.responder);
    await screen.findByRole('heading', { name: '로그인' });
    // 로그인 화면이 열린 뒤에 도착한 이전 계정의 나(예: 떠나기 전에 보낸 요청의 늦은 응답)
    act(() => view.queryClient.setQueryData(ME_QUERY_KEY, meOf('tadm')));
    const seen = watchDom(A_NAME);
    await tempLogin(f);
    expect(view.queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined();
    view.go('/');
    await waitFor(() => expect(location()).toBe('/login?from=%2F'));
    noShell();
    expect(seen()).toEqual([]);
  });

  it('[R-05] 로그인 화면에 들어오면 이전 계정 캐시를 버린다 — 서버 세션이 끝난 뒤 뒤로 가기로 보호 주소에 가도 캐시만으로 셸을 그리지 않는다', async () => {
    const { f, view } = await previousAccountShell();
    f.state.me = null; // 서버에서 세션이 끝남(유휴 만료 등) — 화면의 캐시는 아직 tadm
    view.go('/login');
    await screen.findByRole('heading', { name: '로그인' });
    expect(view.queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined();
    const seen = watchDom(A_NAME);
    view.go(-1);
    await waitFor(() => expect(location()).toBe('/login?from=%2F'));
    noShell();
    expect(seen()).toEqual([]);
  });
});

/** 나중에 여는 문 — 응답을 붙잡아 두는 데 쓴다 */
function gate() {
  let open!: () => void;
  const p = new Promise<void>((r) => (open = r));
  return { p, open };
}
/** path로 가는 POST만 문이 열릴 때까지 붙잡는 가짜 서버 */
const holdOn =
  (f: FakeAuth, path: string, until: Promise<void>): Responder =>
  (url, init) =>
    url.endsWith(path) && init.method === 'POST' ? until.then(() => f.responder(url, init)) : f.responder(url, init);
/** 늦은 응답이 끝까지 처리될 틈 — 가짜 fetch · 본문 읽기 · 이어지는 화면 코드 */
const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  });

describe('화면을 떠난 뒤 도착한 응답 — 리뷰 TP108-03', () => {
  /** 요청을 붙잡은 채 로그인 화면을 떠나 404 안내로 간다 */
  async function leaveWhileWaiting(view: ReturnType<typeof renderApp>, busyButton: string) {
    await waitFor(() => expect(screen.getByRole('button', { name: busyButton }).getAttribute('aria-busy')).toBe('true'));
    view.go('/error?code=404');
    await screen.findByRole('heading', { name: '찾는 화면이나 문서가 없습니다' });
    expect(document.querySelector('#lg-form')).toBeNull();
  }

  it('[BH-login-028] 로그인 응답을 기다리는 사이 화면을 떠나면, 늦게 온 임시 비밀번호 응답이 비밀번호를 보관하지 않고 이동도 하지 않는다', async () => {
    const door = gate();
    const f = fakeAuth(null);
    f.login.push({ status: 200, body: { ok: true, pwChangeRequired: true }, me: meOf('tdatmp') });
    const view = renderApp('/login?from=%2Fmodel', holdOn(f, '/auth/login', door.p));
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('tdatmp', LOGIN_PW);
    await leaveWhileWaiting(view, '로그인');
    door.open();
    await waitFor(() => expect(sentTo(f, '/auth/login')).toHaveLength(1));
    await settle();
    expect(setSpy).not.toHaveBeenCalled();
    expect(location()).toBe('/error?code=404');
    expect(document.querySelector('#lg-change')).toBeNull();
    expectNoPasswordLeft(view, LOGIN_PW);
  });

  it('[BH-login-040] 로그인 성공 응답이 화면을 떠난 뒤 오면 이동하지 않는다 — 서버 세션만 바뀌었으니 지금 화면이 나를 다시 읽는다', async () => {
    const door = gate();
    const f = fakeAuth(null);
    f.login.push({ status: 200, body: { ok: true, pwChangeRequired: false }, me: meOf('tmod') });
    const view = renderApp('/login?from=%2Fmodel', holdOn(f, '/auth/login', door.p));
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('tmod', LOGIN_PW);
    await leaveWhileWaiting(view, '로그인');
    door.open();
    await waitFor(() => expect(sentTo(f, '/auth/login')).toHaveLength(1));
    await settle();
    await waitFor(() => expect(location()).toBe('/error?code=404'));
    // 404 안내는 세션이 있으면 셸 안 — 바뀐 세션(tmod)을 다시 읽어 그린다
    expect(await screen.findByRole('button', { name: '사용자 메뉴 · 시험 모델러(외주)' })).toBeTruthy();
    await waitFor(() => expect(location()).toBe('/error?code=404'));
  });

  it('[BH-login-035] 비밀번호 변경 응답이 화면을 떠난 뒤 오면 이동하지 않고, 보관값은 지운 채로 남는다', async () => {
    const door = gate();
    const f = fakeAuth(null);
    f.login.push({ status: 200, body: { ok: true, pwChangeRequired: true }, me: meOf('tdatmp') });
    f.password.push({ status: 200, body: { ok: true }, me: { ...meOf('tdatmp'), pwChangeRequired: false } });
    const view = renderApp('/login?from=%2Fmodel', holdOn(f, '/auth/password', door.p));
    await screen.findByRole('heading', { name: '로그인' });
    submitLogin('tdatmp', LOGIN_PW);
    await waitFor(() => expect($<HTMLFormElement>('#lg-change').hidden).toBe(false));
    submitChange(NEW_PW, NEW_PW);
    await leaveWhileWaiting(view, '비밀번호 바꾸고 계속');
    expect(holder()?.get()).toBeNull();
    door.open();
    await waitFor(() => expect(sentTo(f, '/auth/password')).toHaveLength(1));
    await settle();
    await waitFor(() => expect(location()).toBe('/error?code=404'));
    expect(holder()?.get()).toBeNull();
    expect(setSpy).toHaveBeenCalledTimes(1);
    expectNoPasswordLeft(view, LOGIN_PW, NEW_PW);
  });
});

describe('돌아갈 주소 — 이동에 쓰는 최종 문자열로 검사(리뷰 TP108-02)', () => {
  it('[BH-login-007] 정규화하면 프로토콜 상대가 되는 from · 대소문자나 인코딩만 다른 로그인 화면도 무시 — 배너는 ‘홈’, 로그인 뒤 /', async () => {
    for (const from of ['/.//evil.example', '/..//evil.example/x', '/%2F%2Fevil.example', '/LOGIN', '/%6Cogin', '/login//']) {
      const f = fakeAuth(null);
      f.login.push({ status: 200, body: { ok: true, pwChangeRequired: false }, me: meOf('tadm') });
      renderApp(`/login?expired=1&from=${encodeURIComponent(from)}`, f.responder);
      await screen.findByRole('heading', { name: '로그인' });
      expect($('#lg-banner b').textContent, from).toBe('홈');
      submitLogin('tadm', LOGIN_PW);
      await waitFor(() => expect(location(), from).toBe('/'));
      cleanup();
    }
  });
});

describe('F-182 — 화면 검사 실패 때도 비밀번호 칸을 비운다(서버 실패 때와 같게)', () => {
  it('[BH-login-009] ID를 비우고 제출하면 ‘ID를 입력하세요’ + 비밀번호 칸 비움', async () => {
    renderApp('/login', fakeAuth(null).responder);
    await screen.findByRole('heading', { level: 1, name: '로그인' });
    submitLogin('', LOGIN_PW);
    expect(loginErr().textContent).toBe('ID를 입력하세요');
    expect(pwBox().value).toBe('');
  });

  it('[BH-login-031] 규칙 위반 · [BH-login-032] 이전과 같음 · [BH-login-033] 확인 불일치 — 새 비밀번호 두 칸을 비운다', async () => {
    const f = fakeAuth(null);
    renderApp('/login', f.responder);
    await tempLogin(f);
    submitChange('short', 'short');
    expect(changeErr().textContent).toBe('비밀번호 규칙: 9자 이상 · 숫자 포함 · 특수문자(!@#$ 등) 포함');
    expect([n1Box().value, n2Box().value]).toEqual(['', '']);
    submitChange(LOGIN_PW, LOGIN_PW);
    expect(changeErr().textContent).toBe('이전 비밀번호와 같습니다');
    expect([n1Box().value, n2Box().value]).toEqual(['', '']);
    submitChange(NEW_PW, `${NEW_PW}x`);
    expect(changeErr().textContent).toBe('비밀번호가 서로 다릅니다');
    expect([n1Box().value, n2Box().value]).toEqual(['', '']);
    expect(sentTo(f, '/api/v1/auth/password')).toHaveLength(0);
  });
});
