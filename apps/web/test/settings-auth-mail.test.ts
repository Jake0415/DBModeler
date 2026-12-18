// @vitest-environment jsdom
// 설정 › 사용자 · 역할 인증 방식 막대(목업 settings.html 557 ~ 570줄) · 설정 › 기관 메일 알림(SMTP — 89 ~ 92줄, F-779) — T-P4-304.
// 계약: auth-sso 조각 authGetPolicy · authUpdatePolicy(권한 users) · orgGetMail · orgUpdateMail · orgTestMail(권한 settings). 서버는 모의 응답.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AuthPolicy, OrgMail } from '@neodb/domain';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { fakeOrg } from './orgServer';
import { authPlan, mailEdit, mailPlan, mailView, MAIL_OFF } from '../src/pages/settings/authMailRules';

afterEach(() => cleanup());

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const toastText = (t: string) => screen.findByText(t, { selector: '.toast *' });
const type = (el: HTMLElement, v: string) => fireEvent.change(el, { target: { value: v } });

const MAIL: OrgMail = { host: 'mail.kda.go.kr', port: 587, security: 'starttls', from: 'neodb@kda.go.kr', user: 'neodb', passwordRef: 'env:SMTP_PASSWORD', rev: 4, updatedAt: null, updatedBy: null };
const POLICY: AuthPolicy = {
  mode: 'local', sso: null, breakGlassNets: [], pwMin: 9, pwDays: 90, lockFails: 5, lockMin: 10, idleMin: 30, warnMin: 5, rev: 2, updatedAt: null, updatedBy: null,
};
type Ans = { status: number; body?: unknown };
type Sent = { url: string; method: string; body: unknown; headers: Headers };

function server(o: { mail?: OrgMail | Ans; policy?: AuthPolicy | Ans; putPolicy?: Ans[]; putMail?: Ans[]; test?: Ans[] } = {}) {
  const f = fakeOrg(meOf('tadm', '2026-12-07'), { ver: 3 });
  const sent: Sent[] = [];
  let mail = o.mail ?? MAIL;
  let policy = o.policy ?? POLICY;
  const inner = f.responder;
  const responder = async (url: string, init: RequestInit) => {
    const method = init.method ?? 'GET';
    const path = new URL(url, 'http://x').pathname;
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    const rec = () => sent.push({ url, method, body, headers: new Headers(init.headers) });
    if (path === '/api/v1/org/mail') {
      rec();
      if (method === 'GET') return 'status' in mail ? mail : { status: 200, body: mail };
      const c = o.putMail?.shift();
      if (c) return c;
      mail = { ...(body as OrgMail), rev: (mail as OrgMail).rev + 1, updatedAt: '2026-12-07T03:00:00.000Z', updatedBy: 'tadm' };
      return { status: 200, body: mail };
    }
    if (path === '/api/v1/org/mail/test') {
      rec();
      return o.test?.shift() ?? { status: 202, body: { mailId: 'm-1', to: 'tadm@kda.go.kr' } };
    }
    if (path === '/api/v1/auth/policy') {
      rec();
      if (method === 'GET') return 'status' in policy ? policy : { status: 200, body: policy };
      const c = o.putPolicy?.shift();
      if (c) return c;
      policy = { ...(policy as AuthPolicy), ...(body as object), rev: (policy as AuthPolicy).rev + 1 } as AuthPolicy;
      return { status: 200, body: policy };
    }
    return inner(url, init);
  };
  return { f, responder, sent };
}

describe('순수 함수', () => {
  it('[F-779][BH-settings-030] SMTP 한 칸 = 호스트:포트 · 보안은 포트가 같으면 저장값 · 바뀌면 포트 기본 · 계정 · 비밀번호 참조는 그대로(값 없음)', () => {
    expect(mailView(MAIL, null)).toEqual({ server: 'mail.kda.go.kr:587', from: 'neodb@kda.go.kr' });
    expect(mailPlan(MAIL, { server: ' mail.kda.go.kr:587 ', from: 'NeoDB@KDA.go.kr' })).toEqual({ ok: true, body: { host: 'mail.kda.go.kr', port: 587, security: 'starttls', from: 'neodb@kda.go.kr', user: 'neodb', passwordRef: 'env:SMTP_PASSWORD' } });
    expect(mailPlan({ ...MAIL, security: 'none' }, { server: 'mail.kda.go.kr:587', from: 'a@b.kr' })).toMatchObject({ ok: true, body: { security: 'none' } });
    expect(mailPlan(MAIL, { server: 'smtp.kda.go.kr:465', from: 'a@b.kr' })).toMatchObject({ ok: true, body: { port: 465, security: 'tls' } });
    expect(mailPlan(MAIL, { server: 'smtp.kda.go.kr', from: 'a@b.kr' })).toMatchObject({ ok: true, body: { port: 587 } });
    expect(mailPlan(MAIL, { server: '', from: '' })).toEqual({ ok: true, body: MAIL_OFF });
    expect(mailPlan(MAIL, { server: '', from: 'a@b.kr' })).toEqual({ ok: false, field: 'server', text: 'SMTP 서버를 입력하세요' });
    expect(mailPlan(MAIL, { server: 'mail kda:99999', from: 'a@b.kr' })).toEqual({ ok: false, field: 'server', text: 'SMTP 서버는 호스트:포트로 입력하세요(예: mail.kda.go.kr:587)' });
    expect(mailPlan(MAIL, { server: 'mail.kda.go.kr:25', from: ' ' })).toEqual({ ok: false, field: 'from', text: '발신 주소를 입력하세요' });
    expect(mailPlan(MAIL, { server: 'mail.kda.go.kr:25', from: 'a@@b' })).toEqual({ ok: false, field: 'from', text: '발신 주소 형식이 맞지 않습니다' });
    expect(JSON.stringify(mailPlan(MAIL, { server: 'mail.kda.go.kr:25', from: 'a@b.kr' }))).not.toMatch(/password"\s*:/);
  });
  it('[F-779][BH-settings-030] 편집값은 저장값과 다른 칸만', () => {
    expect(mailEdit(MAIL, null, { server: 'mail.kda.go.kr:587' })).toBeNull();
    expect(mailEdit(MAIL, null, { server: 'x.kr:25' })).toEqual({ server: 'x.kr:25' });
    expect(mailEdit(MAIL, { server: 'x.kr:25' }, { from: 'neodb@kda.go.kr', server: 'mail.kda.go.kr:587' })).toBeNull();
  });
  it('[BH-settings-078][BH-settings-080] 인증 방식 저장 본문 — SSO면 IdP 주소 필수 · 저장된 참조는 그대로 · ID만이면 SSO 칸 null', () => {
    const p: AuthPolicy = { ...POLICY, mode: 'both', sso: { protocol: 'saml', entryUrl: 'https://old', issuer: null, clientId: null, spEntityId: 'urn:sp', certRef: 'file:/run/secrets/idp.pem', clientSecretRef: null, idClaim: null }, breakGlassNets: ['10.0.0.0/8'] };
    expect(authPlan(p, { mode: 'sso', protocol: 'saml', url: '  ' })).toEqual({ ok: false, field: 'url', text: 'SSO를 쓰려면 IdP 주소를 입력하세요' });
    // 같은 프로토콜이면 저장된 참조 · 발급자를 그대로 얹는다
    expect(authPlan(p, { mode: 'sso', protocol: 'saml', url: ' https://sso.kda.local ' })).toEqual({
      ok: true,
      body: { mode: 'sso', sso: { ...p.sso, protocol: 'saml', entryUrl: 'https://sso.kda.local' }, breakGlassNets: ['10.0.0.0/8'] },
    });
    // TP4304-03: 프로토콜을 바꾸면 이전 공급자의 발급자 · 참조는 싣지 않는다(서버가 새 프로토콜 설정을 환경 변수로 채움)
    expect(authPlan(p, { mode: 'sso', protocol: 'oidc', url: ' https://sso.kda.local ' })).toEqual({
      ok: true,
      body: { mode: 'sso', sso: { protocol: 'oidc', entryUrl: 'https://sso.kda.local' }, breakGlassNets: ['10.0.0.0/8'] },
    });
    const samlIssuer: AuthPolicy = { ...p, sso: { ...p.sso!, issuer: 'urn:kda:idp' } };
    const toOidc = authPlan(samlIssuer, { mode: 'both', protocol: 'oidc', url: 'https://sso.kda.local' });
    expect(toOidc.ok && JSON.stringify(toOidc.body)).not.toMatch(/urn:kda:idp|urn:sp|idp\.pem/);
    // 저장된 SSO가 없으면 프로토콜 · 주소만
    expect(authPlan(POLICY, { mode: 'both', protocol: 'saml', url: 'https://sso.kda.local' })).toEqual({
      ok: true,
      body: { mode: 'both', sso: { protocol: 'saml', entryUrl: 'https://sso.kda.local' }, breakGlassNets: [] },
    });
    expect(authPlan(p, { mode: 'local', protocol: 'saml', url: '' })).toEqual({ ok: true, body: { mode: 'local', sso: null, breakGlassNets: ['10.0.0.0/8'] } });
  });
});

describe('설정 › 기관 — 메일 알림(F-779)', () => {
  const open = (o?: Parameters<typeof server>[0]) => {
    const s = server(o);
    renderApp('/settings#org', s.responder, '2026-12-07');
    return s;
  };
  const host = () => screen.findByLabelText<HTMLInputElement>('SMTP 서버');

  it('[F-779][BH-settings-030] SMTP 서버 · 발신 주소 칸(저장값) — 고치면 저장 바에 잡히고 [저장]이면 메일 설정 저장(If-Match rev, 비밀번호 값 없음)', async () => {
    const s = open();
    const h = await host();
    await waitFor(() => expect(h.value).toBe('mail.kda.go.kr:587'));
    expect(screen.getByLabelText<HTMLInputElement>('발신 주소').value).toBe('neodb@kda.go.kr');
    expect(screen.getByRole('heading', { name: '알림 · 연결' })).toBeTruthy();
    type(h, 'smtp.kda.go.kr:465');
    await waitFor(() => expect($('#sb-msg')!.textContent).toBe('저장하지 않은 변경 1건 · 기관'));
    fireEvent.click(screen.getByRole('button', { name: '변경 보기' }));
    expect(within($('#sb-pop')!).getByText('기관 · 메일 알림 · SMTP 서버 mail.kda.go.kr:587 → smtp.kda.go.kr:465')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await toastText('저장했습니다 — 메일 알림. 다음 신청부터 적용되고 감사 로그에 남았습니다');
    const put = s.sent.find((x) => x.method === 'PUT' && x.url.endsWith('/org/mail'))!;
    expect(put.headers.get('if-match')).toBe('4');
    expect(put.body).toEqual({ host: 'smtp.kda.go.kr', port: 465, security: 'tls', from: 'neodb@kda.go.kr', user: 'neodb', passwordRef: 'env:SMTP_PASSWORD' });
    expect(s.sent.some((x) => x.method === 'PUT' && x.url.endsWith('/approval-policy'))).toBe(false);
    await waitFor(() => expect($('#sb-msg')!.textContent).toMatch(/^저장됨/));
  });

  it('[F-779] 저장 전 검사 — 발신 주소 형식이 틀리면 보내지 않고 안내 · 칸 포커스', async () => {
    const s = open();
    await waitFor(async () => expect((await host()).value).toBe('mail.kda.go.kr:587'));
    const from = screen.getByLabelText<HTMLInputElement>('발신 주소');
    type(from, 'neodb@@kda');
    fireEvent.click(await screen.findByRole('button', { name: '저장' }));
    await toastText('저장하지 않았습니다 — 발신 주소 형식이 맞지 않습니다');
    expect(document.activeElement).toBe(from);
    expect(s.sent.some((x) => x.method === 'PUT')).toBe(false);
  });

  it('[F-779] 서버 거절(400 · 409 판 경합)은 그 문구 · 판 경합이면 메일 설정을 다시 받는다', async () => {
    const s = open({ putMail: [{ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요' } }] });
    type(await host(), 'smtp.kda.go.kr:25');
    fireEvent.click(await screen.findByRole('button', { name: '저장' }));
    await toastText('저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요');
    await waitFor(() => expect(s.sent.filter((x) => x.method === 'GET' && x.url.endsWith('/org/mail')).length).toBe(2));
  });

  // TP4304-02: 저장 순서 메일 → 기관 정보 → 결재 정책 — 실패마다 실제로 저장된 항목과 저장 바에 남은 변경을 나눠 알린다(T-P4-103-fix1 8줄)
  it('[TP4304-02] 메일 저장 + 기관 정보 실패 — ‘메일 알림은 저장했습니다 — 기관 정보는 저장하지 않았습니다’ · 저장 바에 기관 정보만 남음', async () => {
    const s = open();
    const h = await host();
    await waitFor(() => expect(h.value).toBe('mail.kda.go.kr:587'));
    type(h, 'smtp.kda.go.kr:465');
    const name = await waitFor(() => {
      const d = screen.getByLabelText<HTMLInputElement>('기관명');
      expect(d.value).toBe('한국데이터진흥원');
      return d;
    });
    type(name, '한국데이터원');
    await waitFor(() => expect($('#sb-msg')!.textContent).toBe('저장하지 않은 변경 2건 · 기관'));
    s.f.queue.updateInfo = [{ status: 500 }];
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await toastText('메일 알림은 저장했습니다 — 기관 정보는 저장하지 않았습니다(이유는 다음 알림). 기관 정보 변경은 저장 바에 남아 있습니다');
    expect(s.sent.filter((x) => x.method === 'PUT' && x.url.endsWith('/org/mail')).length).toBe(1);
    await waitFor(() => expect($('#sb-msg')!.textContent).toBe('저장하지 않은 변경 1건 · 기관'));
    expect(screen.getByLabelText<HTMLInputElement>('기관명').value).toBe('한국데이터원');
    expect(screen.queryByText(/^저장했습니다 — /)).toBeNull();
  });

  it('[TP4304-02] 메일 · 기관 정보 저장 + 결재 정책 실패 — ‘메일 알림 · 기관 정보는 저장했습니다 — 결재 정책은 저장하지 않았습니다’', async () => {
    const s = open();
    const h = await host();
    await waitFor(() => expect(h.value).toBe('mail.kda.go.kr:587'));
    type(h, 'smtp.kda.go.kr:465');
    const name = await waitFor(() => {
      const d = screen.getByLabelText<HTMLInputElement>('기관명');
      expect(d.value).toBe('한국데이터진흥원');
      return d;
    });
    type(name, '한국데이터원');
    fireEvent.click($('#self-on')!); // 자기 승인 비허용(기본) → 허용 = 느슨해짐 → 사유 창
    await waitFor(() => expect($('#sb-msg')!.textContent).toBe('저장하지 않은 변경 3건 · 기관'));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    fireEvent.change(within(dlg).getByLabelText(/^사유/), { target: { value: '겸임' } });
    s.f.queue.updatePolicy = [{ status: 500 }];
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
    await toastText('메일 알림 · 기관 정보는 저장했습니다 — 결재 정책은 저장하지 않았습니다(이유는 다음 알림). 결재 정책 변경은 저장 바에 남아 있습니다');
    await waitFor(() => expect($('#sb-msg')!.textContent).toBe('저장하지 않은 변경 1건 · 기관'));
    expect(screen.queryByText(/^기관 정보는 저장했습니다/)).toBeNull();
  });

  it('[TP4304-02] 메일만 저장 + 결재 정책 실패 — 기관 정보를 저장했다고 하지 않는다', async () => {
    const s = open();
    const h = await host();
    await waitFor(() => expect(h.value).toBe('mail.kda.go.kr:587'));
    type(h, 'smtp.kda.go.kr:465');
    await waitFor(() => expect($<HTMLInputElement>('#self-on')).not.toBeNull());
    fireEvent.click($('#self-on')!);
    await waitFor(() => expect($('#sb-msg')!.textContent).toBe('저장하지 않은 변경 2건 · 기관'));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    fireEvent.change(within(dlg).getByLabelText(/^사유/), { target: { value: '겸임' } });
    s.f.queue.updatePolicy = [{ status: 500 }];
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
    await toastText('메일 알림은 저장했습니다 — 결재 정책은 저장하지 않았습니다(이유는 다음 알림). 결재 정책 변경은 저장 바에 남아 있습니다');
    expect(screen.queryByText(/기관 정보는 저장했습니다/)).toBeNull();
  });

  it('[F-779][BH-settings-031] [테스트 발송] — 멱등 키를 붙여 보내고 ‘테스트 메일을 보냈습니다’ · 메일이 꺼져 있으면 서버 문구', async () => {
    const s = open({ test: [{ status: 202, body: { mailId: 'm-1', to: 'tadm@kda.go.kr' } }, { status: 409, body: { code: 'CONFLICT_STATE', message: '보내지 않았습니다. 메일 설정이 꺼져 있습니다. SMTP 서버와 발신 주소를 저장한 뒤 다시 하세요', detail: { reason: 'mail_off' } } }] });
    await host();
    fireEvent.click(screen.getByRole('button', { name: '테스트 발송' }));
    await toastText('테스트 메일을 보냈습니다');
    const t = s.sent.find((x) => x.url.endsWith('/org/mail/test'))!;
    expect(t.method).toBe('POST');
    expect(t.headers.get('idempotency-key')).toMatch(/.{8,}/);
    fireEvent.click(screen.getByRole('button', { name: '테스트 발송' }));
    await toastText('보내지 않았습니다. 메일 설정이 꺼져 있습니다. SMTP 서버와 발신 주소를 저장한 뒤 다시 하세요');
  });

  it('[F-779] 메일 설정을 못 받으면(서버 없음) 칸을 흐리게 + 이유, 기관 탭의 나머지는 그대로', async () => {
    open({ mail: { status: 404, body: { code: 'NOT_FOUND', message: '없습니다' } } });
    const h = await host();
    await waitFor(() => expect(h.disabled).toBe(true));
    expect(screen.getByLabelText<HTMLInputElement>('발신 주소').disabled).toBe(true);
    expect($('#smtp-err')!.textContent).toMatch(/^메일 설정을 불러오지 못했습니다/);
    expect(screen.getByRole('button', { name: '테스트 발송' }).getAttribute('aria-disabled')).toBe('true');
    expect($('#fin-dict')).not.toBeNull();
  });
});

describe('설정 › 사용자 · 역할 — 인증 방식 막대', () => {
  const open = (o?: Parameters<typeof server>[0]) => {
    const s = server(o);
    renderApp('/settings#users', s.responder, '2026-12-07');
    return s;
  };
  const seg = () => screen.findByRole('group', { name: '인증 방식' });

  it('[BH-settings-076] 세 방식 버튼(지금 방식 켜짐) · 설명 · 비밀번호 정책 요약 · [인증 설정 저장]', async () => {
    open();
    const g = await seg();
    await waitFor(() => expect(within(g).getByRole('button', { name: 'ID · 비밀번호' }).className).toBe('on'));
    expect(within(g).getAllByRole('button').map((b) => b.textContent)).toEqual(['ID · 비밀번호', '+ SSO 선택', 'SSO만']);
    expect($('#au-desc')!.textContent).toBe('독립 인트라넷 기본 · 계정을 이 화면에서 만듭니다');
    expect($('#authbar')!.textContent).toContain('비밀번호 9자 이상 · 영문·숫자·특수문자 · 90일마다 변경 · 5회 틀리면 10분 잠김');
    expect(screen.queryByLabelText('IdP 주소')).toBeNull();
    expect(screen.getByRole('button', { name: '인증 설정 저장' })).toBeTruthy();
    // 막대는 사용자 목록 위
    expect($('#authbar')!.compareDocumentPosition($('#u-q')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('[BH-settings-077][BH-settings-078] 방식 버튼은 미리보기 · SSO면 프로토콜 · IdP 주소 칸, 주소가 비면 ‘SSO를 쓰려면 IdP 주소를 입력하세요’ · 주소 칸 포커스', async () => {
    const s = open();
    fireEvent.click(within(await seg()).getByRole('button', { name: 'SSO만' }));
    expect($('#au-desc')!.textContent).toBe('SSO로만 로그인 · 장애 때는 Admin만 ID · 비밀번호로 비상 로그인');
    expect(screen.getByLabelText<HTMLSelectElement>('SSO').value).toBe('saml');
    const url = screen.getByLabelText<HTMLInputElement>('IdP 주소');
    expect(url.placeholder).toBe('IdP 주소 (예: https://sso.kda.local)');
    expect(s.sent.some((x) => x.method === 'PUT')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '인증 설정 저장' }));
    await toastText('SSO를 쓰려면 IdP 주소를 입력하세요');
    expect(document.activeElement).toBe(url);
    expect(s.sent.some((x) => x.method === 'PUT')).toBe(false);
  });

  it('[BH-settings-079] SSO만 + 비상 로그인 관리자 없음 — 서버 409 no_break_glass_admin 문구', async () => {
    open({ putPolicy: [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'no_break_glass_admin' } } }] });
    fireEvent.click(within(await seg()).getByRole('button', { name: 'SSO만' }));
    type(screen.getByLabelText('IdP 주소'), 'https://sso.kda.local');
    fireEvent.click(screen.getByRole('button', { name: '인증 설정 저장' }));
    await toastText('SSO만 쓰려면 비상 로그인할 수 있는 관리자(ID · 비밀번호 계정, 사용 중)가 한 명 이상 있을 때만 바꿀 수 있습니다');
  });

  it('[BH-settings-080] 올바르게 저장 — 인증 방식 저장(If-Match rev · 프로토콜 · IdP 주소) · ‘인증 방식을 저장했습니다 — (방식) · 감사 로그에 기록’', async () => {
    const s = open();
    fireEvent.click(within(await seg()).getByRole('button', { name: '+ SSO 선택' }));
    fireEvent.change(screen.getByLabelText('SSO'), { target: { value: 'oidc' } });
    type(screen.getByLabelText('IdP 주소'), 'https://sso.kda.local');
    fireEvent.click(screen.getByRole('button', { name: '인증 설정 저장' }));
    await toastText('인증 방식을 저장했습니다 — ID · 비밀번호 + SSO(선택) · 감사 로그에 기록');
    const put = s.sent.find((x) => x.method === 'PUT' && x.url.endsWith('/auth/policy'))!;
    expect(put.headers.get('if-match')).toBe('2');
    expect(put.body).toEqual({ mode: 'both', sso: { protocol: 'oidc', entryUrl: 'https://sso.kda.local' }, breakGlassNets: [] });
    await waitFor(() => expect(within($('#au-mode')!).getByRole('button', { name: '+ SSO 선택' }).className).toBe('on'));
  });

  it('[BH-settings-076] 인증 설정을 못 받으면 막대에 이유만(조작 없음) — 사용자 목록은 그대로', async () => {
    open({ policy: { status: 404, body: { code: 'NOT_FOUND', message: '없습니다' } } });
    await waitFor(() => expect($('#authbar')!.textContent).toMatch(/인증 방식인증 설정을 불러오지 못했습니다/));
    expect(screen.queryByRole('button', { name: '인증 설정 저장' })).toBeNull();
    expect($('#u-q')).not.toBeNull();
  });
});

// TP6G6B5-03 · BH-settings-088(목업 settings.html 633줄) — 사용자 등록 안내는 기관 인증 방식을 따른다: SSO만이면 이 시스템의 비밀번호를 만들지 않는다
describe('[TP6G6B5-03][BH-settings-088] 사용자 등록 — 인증 방식별 비밀번호 안내', () => {
  const SSO_TEXT = 'SSO 계정으로 만듭니다 — 이 시스템의 비밀번호는 만들지 않습니다.';
  const PW_TEXT = '비밀번호는 관리자가 정하지 않습니다. 등록하면 임시 비밀번호(12자)가 만들어져 한 번만 보입니다.';
  const openNew = async (policy: AuthPolicy) => {
    const s = server({ policy });
    renderApp('/settings#users', s.responder, '2026-12-07');
    await screen.findByRole('group', { name: '인증 방식' });
    fireEvent.click(await screen.findByRole('button', { name: '사용자 등록' }));
    await waitFor(() => expect($('#pn-acct h2')?.textContent).toBe('사용자 등록'));
    return s;
  };
  const caption = () => $('#pn-acct .banner .caption')?.textContent ?? '';

  it('[TP6G6B5-03][BH-settings-088] SSO만 — ‘SSO 계정으로 만듭니다 — 이 시스템의 비밀번호는 만들지 않습니다.’ · 임시 비밀번호 안내 없음', async () => {
    await openNew({ ...POLICY, mode: 'sso', sso: { protocol: 'saml', entryUrl: 'https://sso.kda.local' } as AuthPolicy['sso'] });
    await waitFor(() => expect(caption()).toBe(SSO_TEXT));
    expect($('#pn-acct')!.textContent).not.toContain('임시 비밀번호');
    expect($('#pn-acct .banner .caption b')?.textContent).toBe('SSO 계정');
  });

  it('[TP6G6B5-03][BH-settings-088] ID · 비밀번호(로컬 허용) — 임시 비밀번호(12자) 한 번만 안내', async () => {
    await openNew(POLICY);
    await waitFor(() => expect(caption()).toContain(PW_TEXT));
    expect(caption()).not.toContain('SSO 계정');
  });

  it('[TP6G6B5-03][BH-settings-088] ID · 비밀번호 + SSO(선택) — 로컬도 허용하므로 임시 비밀번호 안내', async () => {
    await openNew({ ...POLICY, mode: 'both', sso: { protocol: 'saml', entryUrl: 'https://sso.kda.local' } as AuthPolicy['sso'] });
    await waitFor(() => expect(caption()).toContain(PW_TEXT));
    expect(caption()).not.toContain('SSO 계정');
  });
});
