// @vitest-environment jsdom
// 로그인 SSO · 비상 로그인 · 비밀번호 기한(T-P4-304) — 목업 login.html 58 · 65 ~ 72 · 79 · 91 · 95 ~ 96줄.
// 계약: auth-sso 조각(authGetOptions · authSsoStart · authBreakGlass) + authLogin 응답의 pwChangeReason · pwDays(302가 더함). 서버는 모의 응답.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { fakeAuth, type FakeAuth } from './authServer';
import { meOf } from './fixtures';
import { idpNav } from '../src/pages/login/loginRules';

configure({ asyncUtilTimeout: 4000 });

const PW = 'Login!pw1x';
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const type = (el: HTMLInputElement, v: string) => fireEvent.change(el, { target: { value: v } });
const loc = () => screen.getByTestId('location').textContent;

type Ans = { status: number; body?: unknown };
/** 인증 가짜 서버 + SSO 조각 응답 */
function sso(mode: 'local' | 'both' | 'sso' | null, more: { start?: Ans; glass?: Ans[] } = {}) {
  const f: FakeAuth = fakeAuth(null);
  const glass = more.glass ?? [];
  const sent: Array<{ url: string; method: string; body: unknown }> = [];
  const responder = (url: string, init: RequestInit) => {
    const method = init.method ?? 'GET';
    if (url.includes('/api/v1/auth/options')) {
      sent.push({ url, method, body: null });
      return mode ? { status: 200, body: { mode, protocol: mode === 'local' ? null : 'saml', protocolLabel: mode === 'local' ? null : 'SAML 2.0' } } : { status: 404 };
    }
    if (url.includes('/api/v1/auth/sso/start')) {
      sent.push({ url, method, body: null });
      return more.start ?? { status: 200, body: { protocol: 'oidc', method: 'GET', url: 'https://idp.kda.local/authorize?state=x', fields: null } };
    }
    if (url.endsWith('/api/v1/auth/break-glass')) {
      sent.push({ url, method, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
      const r = glass.shift() ?? { status: 200, body: { ok: true, pwChangeRequired: false, pwChangeReason: null } };
      if (r.status === 200) f.state.me = meOf('tadm');
      return r;
    }
    return f.responder(url, init);
  };
  return { f, responder, sent };
}

let assign: ReturnType<typeof vi.spyOn>;
let submit: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  assign = vi.spyOn(idpNav, 'assign').mockImplementation(() => {});
  submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.querySelectorAll('form[data-idp]').forEach((x) => x.remove());
});

const openBreak = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'SSO 장애 · 관리자 비상 로그인' }));
  return screen.getByLabelText<HTMLInputElement>('비상 로그인 사유 *');
};
const ssoBtn = () => screen.findByRole('button', { name: /사내 SSO로 로그인/ });
/** 글자가 있고 숨은 조상([hidden])이 없는 알림 영역의 문구 — 숨은 폼 안 문구는 빠진다(TP4304-01) */
const shownAlerts = () =>
  [...document.querySelectorAll<HTMLElement>('[role="alert"]')].filter((e) => !e.closest('[hidden]') && (e.textContent ?? '') !== '').map((e) => e.textContent);

describe('로그인 — 인증 방식', () => {
  it('[BH-login-019] 겸용 — ID · 비밀번호 폼 아래 ‘또는’ 구분선 + [사내 SSO로 로그인 SAML 2.0](보조 버튼)', async () => {
    const s = sso('both');
    renderApp('/login', s.responder);
    const b = await ssoBtn();
    expect(b.textContent).toBe('사내 SSO로 로그인 SAML 2.0');
    expect(b.className).toBe('btn');
    expect($('#lg-sso .lg-sep')?.textContent).toBe('또는');
    expect($<HTMLFormElement>('#lg-form')!.hidden).toBe(false);
    expect($('#lg-sub')!.textContent).toBe('ID와 비밀번호를 입력하세요.');
    expect(screen.queryByRole('button', { name: 'SSO 장애 · 관리자 비상 로그인' })).toBeNull();
    // 폼이 SSO 버튼보다 위(문서 순서)
    expect($('#lg-form')!.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('[BH-login-020] SSO만 — 안내 문구 · ID 폼 숨김 · SSO 주 버튼 · 그 아래 비상 로그인 버튼 · SSO 도움말', async () => {
    const s = sso('sso');
    renderApp('/login', s.responder);
    const b = await ssoBtn();
    expect(b.className).toBe('btn primary');
    expect($('#lg-sub')!.textContent).toBe('기관 통합 인증(SSO)으로 로그인합니다.');
    expect($<HTMLFormElement>('#lg-form')!.hidden).toBe(true);
    expect($('#lg-sso .lg-sep')).toBeNull();
    const br = screen.getByRole('button', { name: 'SSO 장애 · 관리자 비상 로그인' });
    expect(b.compareDocumentPosition(br) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect($('#lg-help')!.textContent).toBe('SSO에 문제가 있으면 기관 IT 지원(내선 1234)에 문의하세요.');
  });

  it('[BH-login-019] ID만 · 인증 방식을 못 받음 — SSO 버튼 없이 지금 화면 그대로', async () => {
    for (const mode of ['local', null] as const) {
      const s = sso(mode);
      renderApp('/login', s.responder);
      await waitFor(() => expect(s.sent.some((x) => x.url.includes('/auth/options'))).toBe(true));
      expect(screen.queryByRole('button', { name: /사내 SSO로 로그인/ })).toBeNull();
      expect($<HTMLFormElement>('#lg-form')!.hidden).toBe(false);
      expect($('#lg-help')!.textContent).toContain('번 틀리면');
      cleanup();
    }
  });
});

describe('로그인 — SSO 시작', () => {
  it('[BH-login-022] [사내 SSO로 로그인] → 시작 요청(돌아갈 화면) → 받은 IdP 주소로 이동(GET)', async () => {
    const s = sso('both');
    renderApp('/login?from=%2Fmodel%3Farea%3Drq', s.responder);
    fireEvent.click(await ssoBtn());
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://idp.kda.local/authorize?state=x'));
    const st = s.sent.find((x) => x.url.includes('/auth/sso/start'))!;
    expect(new URL(st.url, 'http://x').searchParams.get('returnTo')).toBe('/model?area=rq');
  });

  // TP4204-01 — 목업 login.html 70줄: SSO 성공도 비밀번호 로그인과 같은 go()(시작 화면 판정). 서버는 돌아갈 화면(returnTo)으로 보내므로 시작할 때 정한다
  it.each([
    ['approvals', '/approvals'],
    // F-1471 — IdP 전이라 사람을 모른다: 홈이 사람을 안 뒤 그 사람의 마지막 영역으로 보낸다(/?start=recent)
    ['recent', '/?start=recent'],
    ['home', null],
  ] as const)('[TP4204-01][BH-login-038][BH-login-041] from 없이 SSO — 시작 화면 %s → 돌아갈 화면 %s', async (start, want) => {
    localStorage.setItem('neodb-start', start);
    const s = sso('both');
    renderApp('/login', s.responder);
    fireEvent.click(await ssoBtn());
    await waitFor(() => expect(assign).toHaveBeenCalled());
    const st = s.sent.find((x) => x.url.includes('/auth/sso/start'))!;
    expect(new URL(st.url, 'http://x').searchParams.get('returnTo')).toBe(want);
  });

  it('[TP4204-01] from이 있으면 시작 화면 설정보다 from이 먼저', async () => {
    localStorage.setItem('neodb-start', 'approvals');
    const s = sso('both');
    renderApp('/login?from=%2Fdictionary', s.responder);
    fireEvent.click(await ssoBtn());
    await waitFor(() => expect(assign).toHaveBeenCalled());
    const st = s.sent.find((x) => x.url.includes('/auth/sso/start'))!;
    expect(new URL(st.url, 'http://x').searchParams.get('returnTo')).toBe('/dictionary');
  });

  it('[BH-login-022] SAML POST — 숨은 폼(값은 속성으로)을 만들어 IdP로 제출', async () => {
    const s = sso('sso', { start: { status: 200, body: { protocol: 'saml', method: 'POST', url: 'https://idp.kda.local/saml/sso', fields: { SAMLRequest: '"><script>x</script>', RelayState: 'st-1' } } } });
    renderApp('/login', s.responder);
    fireEvent.click(await ssoBtn());
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    const form = submit.mock.contexts[0] as HTMLFormElement;
    expect(form.action).toBe('https://idp.kda.local/saml/sso');
    expect(form.method).toBe('post');
    expect((form.elements.namedItem('SAMLRequest') as HTMLInputElement).value).toBe('"><script>x</script>');
    expect(form.querySelector('script')).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });

  it('[BH-login-022] https가 아닌 주소 · 시작 실패는 이동하지 않고 안내', async () => {
    const s = sso('both', { start: { status: 200, body: { protocol: 'oidc', method: 'GET', url: 'javascript:alert(1)', fields: null } } });
    renderApp('/login', s.responder);
    fireEvent.click(await ssoBtn());
    await waitFor(() => expect($('#lg-err')!.textContent).toBe('SSO 로그인을 시작하지 못했습니다. 잠시 후 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요'));
    expect(assign).not.toHaveBeenCalled();
    cleanup();
    const off = sso('both', { start: { status: 409, body: { code: 'CONFLICT_STATE', message: '시작하지 않았습니다. 이 기관은 SSO를 쓰지 않습니다. ID · 비밀번호로 로그인하세요', detail: { reason: 'sso_off' } } } });
    renderApp('/login', off.responder);
    fireEvent.click(await ssoBtn());
    await waitFor(() => expect($('#lg-err')!.textContent).toBe('시작하지 않았습니다. 이 기관은 SSO를 쓰지 않습니다. ID · 비밀번호로 로그인하세요'));
  });
});

describe('로그인 — SSO 돌아오기 실패', () => {
  it('[BH-login-004][MS-login-3] ?fail=1&err=오류 ID — 빨간 배너 문구 + ‘오류 ID …’(글자로)', async () => {
    renderApp('/login?fail=1&err=E-20261118-SSO1', sso('both').responder);
    const ban = await screen.findByText(/SSO 인증에 실패했습니다/);
    const box = ban.closest('.banner')!;
    expect(box.className).toContain('danger');
    expect(box.textContent).toBe('SSO 인증에 실패했습니다. 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요. 오류 ID E-20261118-SSO1');
    expect(box.querySelector('.mono.caption')!.textContent).toBe('오류 ID E-20261118-SSO1');
  });

  it('[BH-login-004] 오류 ID 모양이 아니면 보이지 않는다 — 주소의 HTML은 글자로도 넣지 않는다', async () => {
    renderApp('/login?fail=1&err=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E', sso(null).responder);
    const box = (await screen.findByText(/SSO 인증에 실패했습니다/)).closest('.banner')!;
    expect(box.textContent).toBe('SSO 인증에 실패했습니다. 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요.');
    expect(box.querySelector('img')).toBeNull();
  });

  it('[BH-login-023] IdP가 확인한 계정이 사용 중지(?fail=stopped) — ‘사용이 중지된 계정입니다. 관리자에게 문의하세요’', async () => {
    renderApp('/login?fail=stopped&err=E-20261118-AB12', sso('sso').responder);
    // TP4304-01: SSO만이면 ID · 비밀번호 폼이 숨는다 — 문구는 숨은 폼 밖(SSO 버튼 자리)에 보여야 한다
    await waitFor(() => expect($('#lg-form')!.hidden).toBe(true));
    await waitFor(() => expect(shownAlerts()).toEqual(['사용이 중지된 계정입니다. 관리자에게 문의하세요']));
    expect($('.banner.danger')).toBeNull();
  });

  it('[BH-login-023] 겸용(폼 보임)이면 문구는 폼 안 오류 자리 하나에만', async () => {
    renderApp('/login?fail=stopped&err=E-20261118-AB12', sso('both').responder);
    await waitFor(() => expect($('#lg-err')!.textContent).toBe('사용이 중지된 계정입니다. 관리자에게 문의하세요'));
    expect(shownAlerts()).toEqual(['사용이 중지된 계정입니다. 관리자에게 문의하세요']);
  });

  it('[BH-login-022] SSO만 — 시작 실패 안내도 숨은 폼 밖에 보인다', async () => {
    const s = sso('sso', { start: { status: 503, body: { code: 'UNAVAILABLE', message: 'x' } } });
    renderApp('/login', s.responder);
    fireEvent.click(await ssoBtn());
    await waitFor(() => expect(shownAlerts()).toEqual(['SSO 로그인을 시작하지 못했습니다. 잠시 후 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요']));
    expect($('#lg-form')!.hidden).toBe(true);
  });
});

describe('로그인 — 관리자 비상 로그인', () => {
  it('[BH-login-024] 버튼이 숨고 ID · 비밀번호 폼 + 맨 위 사유 칸(예시) · 포커스, 안내 문구', async () => {
    renderApp('/login', sso('sso').responder);
    const why = await openBreak();
    expect(screen.queryByRole('button', { name: 'SSO 장애 · 관리자 비상 로그인' })).toBeNull();
    expect($<HTMLFormElement>('#lg-form')!.hidden).toBe(false);
    expect(why.placeholder).toBe('예: SSO 서버 응답 없음(11/19 09:10)');
    expect($('#lg-form .field input')).toBe(why);
    await waitFor(() => expect(document.activeElement).toBe(why));
    expect($('#lg-sub')!.textContent).toBe('SSO 장애 때 지정된 관리자만 ID · 비밀번호로 로그인합니다. 사용 기록이 남고 다른 관리자에게 알림이 갑니다.');
  });

  it('[BH-login-025] 사유를 비우고 [로그인] — ‘비상 로그인 사유를 입력하세요’ · 사유 칸 포커스 · 보내지 않음', async () => {
    const s = sso('sso');
    renderApp('/login', s.responder);
    const why = await openBreak();
    type(why, '   ');
    type(screen.getByLabelText<HTMLInputElement>('ID'), 'tadm');
    type(screen.getByLabelText<HTMLInputElement>('비밀번호'), PW);
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect($('#lg-err')!.textContent).toBe('비상 로그인 사유를 입력하세요'));
    expect(document.activeElement).toBe(why);
    expect(why.getAttribute('aria-invalid')).toBe('true');
    expect(s.sent.some((x) => x.url.endsWith('/break-glass'))).toBe(false);
    expect(s.f.sent.some((x) => x.url.endsWith('/auth/login'))).toBe(false);
  });

  it('[BH-login-026] Admin이 아닌 계정 — 서버 403 AUTH_SSO_ONLY → ‘지금은 SSO 로그인만 허용됩니다. 비상 로그인은 관리자만 할 수 있습니다’', async () => {
    const s = sso('sso', { glass: [{ status: 403, body: { code: 'AUTH_SSO_ONLY', message: '지금은 SSO 로그인만 허용됩니다. 비상 로그인은 관리자만 할 수 있습니다' } }] });
    renderApp('/login', s.responder);
    type(await openBreak(), 'SSO 서버 응답 없음');
    type(screen.getByLabelText<HTMLInputElement>('ID'), 'tmod');
    type(screen.getByLabelText<HTMLInputElement>('비밀번호'), PW);
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect($('#lg-err')!.textContent).toBe('지금은 SSO 로그인만 허용됩니다. 비상 로그인은 관리자만 할 수 있습니다'));
    expect(loc()).toBe('/login');
    expect(screen.getByLabelText<HTMLInputElement>('비밀번호').value).toBe('');
  });

  it('[BH-login-026] 비밀번호가 틀리면 로그인과 같은 문구(계정 · 관리자 여부를 알리지 않음) · 서버 사유 검증(400 why)은 사유 칸으로', async () => {
    const s = sso('sso', {
      glass: [
        { status: 401, body: { code: 'AUTH_INVALID_CREDENTIALS', message: 'x' } },
        { status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', message: '비상 로그인 사유를 입력하세요', field: 'why' } },
      ],
    });
    renderApp('/login', s.responder);
    const why = await openBreak();
    type(why, '장애');
    type(screen.getByLabelText<HTMLInputElement>('ID'), 'tadm');
    type(screen.getByLabelText<HTMLInputElement>('비밀번호'), 'Wrong#1x');
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect($('#lg-err')!.textContent).toBe('ID 또는 비밀번호가 맞지 않습니다. 계속 틀리면 계정이 잠길 수 있습니다'));
    type(screen.getByLabelText<HTMLInputElement>('비밀번호'), PW);
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect(document.activeElement).toBe(why));
    expect($('#lg-err')!.textContent).toBe('비상 로그인 사유를 입력하세요');
  });

  it('[BH-login-027] 성공 — 비상 로그인 요청(ID 소문자 · 사유 앞뒤 공백 뺌)을 보내고 첫 화면으로(감사 · 알림은 서버)', async () => {
    const s = sso('sso');
    renderApp('/login', s.responder);
    type(await openBreak(), '  SSO 서버 응답 없음(11/19 09:10) ');
    type(screen.getByLabelText<HTMLInputElement>('ID'), ' TADM ');
    type(screen.getByLabelText<HTMLInputElement>('비밀번호'), PW);
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect(loc()).toBe('/'));
    const req = s.sent.find((x) => x.url.endsWith('/break-glass'))!;
    expect(req.method).toBe('POST');
    expect(req.body).toEqual({ id: 'tadm', password: PW, why: 'SSO 서버 응답 없음(11/19 09:10)' });
    expect(s.f.sent.some((x) => x.url.endsWith('/auth/login'))).toBe(false);
  });
});

describe('로그인 — 비밀번호 기한', () => {
  it('[BH-login-029] 바꾼 지 설정 일수가 지남(pwChangeReason expired) — 변경 폼 ‘비밀번호를 바꾼 지 N일이 지났습니다. 새 비밀번호를 정하세요.’', async () => {
    const s = sso('local');
    s.f.login.push({ status: 200, body: { ok: true, pwChangeRequired: true, pwChangeReason: 'expired', pwDays: 60 } });
    renderApp('/login', s.responder);
    type(screen.getByLabelText<HTMLInputElement>('ID'), 'tmod');
    type(screen.getByLabelText<HTMLInputElement>('비밀번호'), PW);
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect($<HTMLFormElement>('#lg-change')!.hidden).toBe(false));
    expect($('#lg-change-why')!.textContent).toBe('비밀번호를 바꾼 지 60일이 지났습니다. 새 비밀번호를 정하세요.');
    expect($('#lg-sso')!.hidden).toBe(true);
  });

  it('[BH-login-029] 비상 로그인도 기한이 지났으면 같은 변경 폼(일수를 모르면 기본 90일) · 임시 비밀번호는 지금 문구', async () => {
    const s = sso('sso', { glass: [{ status: 200, body: { ok: true, pwChangeRequired: true, pwChangeReason: 'expired' } }] });
    renderApp('/login', s.responder);
    type(await openBreak(), '장애');
    type(screen.getByLabelText<HTMLInputElement>('ID'), 'tadm');
    type(screen.getByLabelText<HTMLInputElement>('비밀번호'), PW);
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect($('#lg-change-why')!.textContent).toBe('비밀번호를 바꾼 지 90일이 지났습니다. 새 비밀번호를 정하세요.'));
    cleanup();
    const t = sso('local');
    t.f.login.push({ status: 200, body: { ok: true, pwChangeRequired: true } });
    renderApp('/login', t.responder);
    type(screen.getByLabelText<HTMLInputElement>('ID'), 'tmod');
    type(screen.getByLabelText<HTMLInputElement>('비밀번호'), PW);
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect($('#lg-change-why')!.textContent).toBe('임시 비밀번호로 로그인했습니다. 새 비밀번호를 정해야 계속할 수 있습니다.'));
  });
});
