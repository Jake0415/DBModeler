// auth-sso 조각과 화면의 얇은 호출(apps/web/src/pages/login/authSsoApi.ts) · 판정(loginRules · authMailRules)이 어긋나지 않았는지 — T-P4-304.
// 조각 JSON을 읽어 operation 경로 · 메서드, 화면이 읽는 응답 · 보내는 본문의 칸을 비교한다(302 · 303 병합 뒤 생성 타입으로 바꾸면 이 시험도 바꾼다).
// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { AUTH_SSO_OPS, authSsoApi } from '../src/pages/login/authSsoApi';
import { authOptionsOf, breakGlassFailure, changeReasonOf, idpRequestOf, loginModeView, ssoReturnOf, ssoStartFailure, submitToIdp, SSO_ONLY_TEXT } from '../src/pages/login/loginRules';
import { authConflictText, mailPlan } from '../src/pages/settings/authMailRules';

type Schema = { required?: string[]; properties?: Record<string, unknown> };
type Doc = { paths: Record<string, Record<string, { operationId: string; parameters?: Array<{ $ref?: string; name?: string }> }>>; components: { schemas: Record<string, Schema> } };
const doc = JSON.parse(readFileSync(resolve(__dirname, '../../../packages/api-client/contract/fragments/auth-sso.openapi.json'), 'utf8')) as Doc;
const keysOf = (n: string) => Object.keys(doc.components.schemas[n]!.properties ?? {}).sort();

describe('[BH-login-019][F-779] auth-sso 조각 ↔ 화면 authSsoApi', () => {
  it('operationId마다 경로 · 메서드가 조각과 같다', () => {
    const found: Record<string, { method: string; url: string }> = {};
    for (const [url, ops] of Object.entries(doc.paths)) for (const [m, op] of Object.entries(ops)) found[op.operationId] = { method: m.toUpperCase(), url };
    for (const [id, op] of Object.entries(AUTH_SSO_OPS)) expect(found[id], id).toEqual(op);
  });
  it('본문 · 응답 칸 — 비상 로그인 본문 id · password · why, 메일 본문(비밀번호 값 칸 없음), 인증 방식 본문', () => {
    expect(keysOf('BreakGlassBody')).toEqual(['id', 'password', 'why']);
    expect(keysOf('OrgMailBody')).toEqual(['from', 'host', 'passwordRef', 'port', 'security', 'user']);
    expect(Object.keys((mailPlan({ host: 'a.kr', port: 25, security: 'none', from: 'a@b.kr', user: null, passwordRef: null, rev: 0, updatedAt: null, updatedBy: null }, { server: 'a.kr:25', from: 'a@b.kr' }) as { body: object }).body).sort()).toEqual(keysOf('OrgMailBody'));
    expect(keysOf('AuthPolicyBody')).toEqual(['breakGlassNets', 'mode', 'sso']);
    expect(keysOf('AuthOptions')).toEqual(['mode', 'protocol', 'protocolLabel']);
    expect(keysOf('SsoStart')).toEqual(['fields', 'method', 'protocol', 'url']);
    expect(keysOf('LoginAuthFields')).toEqual(['pwChangeReason', 'pwDays']);
  });
  it('저장은 If-Match, 테스트 발송은 Idempotency-Key를 보낸다', async () => {
    const seen: Array<{ url: string; h: Headers; method: string }> = [];
    const api = { request: vi.fn(async (method: string, url: string, o: { ifMatch?: number; idempotencyKey?: string; query?: Record<string, unknown> }) => {
      seen.push({ url, method, h: new Headers({ ...(o.ifMatch !== undefined ? { 'if-match': String(o.ifMatch) } : {}), ...(o.idempotencyKey ? { 'idempotency-key': o.idempotencyKey } : {}) }) });
      return { ok: true, status: 200, data: o.query ?? {}, etag: null };
    }) } as never;
    await authSsoApi.updateMail(api, { host: null, port: null, security: null, from: null, user: null, passwordRef: null }, 3);
    await authSsoApi.updatePolicy(api, { mode: 'local', sso: null, breakGlassNets: [] }, 5);
    await authSsoApi.testMail(api, 'key-123456');
    const st = await authSsoApi.start(api, null);
    expect(seen.map((x) => [x.method, x.url, x.h.get('if-match'), x.h.get('idempotency-key')])).toEqual([
      ['PUT', '/api/v1/org/mail', '3', null],
      ['PUT', '/api/v1/auth/policy', '5', null],
      ['POST', '/api/v1/org/mail/test', null, 'key-123456'],
      ['GET', '/api/v1/auth/sso/start', null, null],
    ]);
    expect(st.ok && st.data).toEqual({ returnTo: undefined });
    expect(authSsoApi.newKey()).not.toBe(authSsoApi.newKey());
  });
});

describe('로그인 판정 — 경계', () => {
  it('[BH-login-020] 인증 방식 응답이 모르는 모양이면 ID · 비밀번호 화면', () => {
    expect(authOptionsOf(null)).toBeNull();
    expect(authOptionsOf({ mode: 'kerberos' })).toBeNull();
    expect(authOptionsOf({ mode: 'sso', protocol: 'x', protocolLabel: 3 })).toEqual({ mode: 'sso', protocol: null, protocolLabel: null });
    expect(loginModeView(null, true).form).toBe(true);
    expect(loginModeView({ mode: 'sso', protocol: null, protocolLabel: null }, false).sso).toEqual({ primary: true, label: '' });
  });
  it('[BH-login-022] IdP 요청 — https만 · POST는 글자 칸만', () => {
    expect(idpRequestOf(null)).toBeNull();
    expect(idpRequestOf({ protocol: 'oidc', method: 'GET', url: 'http://idp' })).toBeNull();
    expect(idpRequestOf({ protocol: 'oidc', method: 'GET', url: 'https:///x' })).toBeNull();
    expect(idpRequestOf({ protocol: 'ldap', method: 'GET', url: 'https://idp' })).toBeNull();
    expect(idpRequestOf({ protocol: 'saml', method: 'POST', url: 'https://idp', fields: null })).toBeNull();
    expect(idpRequestOf({ protocol: 'saml', method: 'POST', url: 'https://idp', fields: { a: 1 } })).toBeNull();
    expect(idpRequestOf({ protocol: 'saml', method: 'PUT', url: 'https://idp', fields: {} })).toBeNull();
    expect(idpRequestOf({ protocol: 'saml', method: 'GET', url: `https://idp/${'x'.repeat(4000)}` })).toBeNull();
    const form = (() => {
      const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {});
      const f = submitToIdp(document, { protocol: 'saml', method: 'POST', url: 'https://idp/sso', fields: null });
      submit.mockRestore();
      return f;
    })();
    expect(form.elements.length).toBe(0);
    form.remove();
  });
  it('[BH-login-004][BH-login-023] 돌아오기 실패 갈래', () => {
    expect(ssoReturnOf(null, 'E-20261118-SSO1')).toBeNull();
    expect(ssoReturnOf('1', 'E-20261118-SSO1')).toEqual({ kind: 'banner', errorId: 'E-20261118-SSO1' });
    expect(ssoReturnOf('expired', null)).toEqual({ kind: 'error', text: '사용 기한이 지난 계정입니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요' });
  });
  it('[BH-login-025][BH-login-026] 비상 로그인 실패 해석', () => {
    expect(SSO_ONLY_TEXT).toBe('지금은 SSO 로그인만 허용됩니다. 비상 로그인은 관리자만 할 수 있습니다');
    expect(breakGlassFailure({ status: 400, error: { code: 'VALIDATION_FORMAT', message: '사유가 너무 깁니다', field: 'why' } })).toEqual({ text: '사유가 너무 깁니다', field: 'why' });
    expect(breakGlassFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: '로그인하지 않았습니다. 지금은 SSO만 모드가 아닙니다. ID · 비밀번호로 로그인하세요' } }).text).toMatch(/SSO만 모드가 아닙니다/);
    expect(breakGlassFailure(undefined).text).toMatch(/^로그인하지 않았습니다/);
    expect(ssoStartFailure(undefined)).toMatch(/^SSO 로그인을 시작하지 못했습니다/);
    expect(ssoStartFailure({ status: 500, error: { code: 'SERVER_INTERNAL', message: 'x' } })).toMatch(/^SSO 로그인을 시작하지 못했습니다/);
  });
  it('[BH-login-029] 변경 이유 — 칸이 없거나 틀리면 임시 비밀번호', () => {
    expect(changeReasonOf(undefined)).toEqual({ reason: 'temp', days: null });
    expect(changeReasonOf({ pwChangeReason: 'expired', pwDays: 0 })).toEqual({ reason: 'expired', days: null });
  });
  it('[BH-settings-079] 인증 방식 저장 거절 문구 — 이유가 표에 없으면 서버 문구', () => {
    expect(authConflictText('sso_config_incomplete', 'x')).toMatch(/SSO 설정이 모자랍니다/);
    expect(authConflictText('other', '서버 문구')).toBe('서버 문구');
  });
});
