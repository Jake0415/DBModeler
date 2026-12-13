import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { ACTOR_EXEMPT_OPERATIONS, AUTH_MODES, MAIL_TEST_TOAST, parseAuthPolicy, parseBreakGlass, parseOrgMail, SMTP_SECURITY, SSO_PROTOCOLS } from '@neodb/domain';
import { PERM_IDS } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P4-301 auth-sso 계약 조각(새) — 인증 방식 · SSO 시작 · 돌아오기 · 비상 로그인 · 메일 설정 · 테스트 발송 + /auth/me · 로그인 응답에 더하는 칸.
 * 행 구현은 302(BE) · 303(worker) · 304(FE)가 한다. 여기서는 계약 모양 · 권한 · 오류 · 예시 · 보안 칸만 본다.
 */
type Json = Record<string, unknown>;
type Media = { schema: Json; example?: unknown; examples?: Record<string, { value: Json }> };
type Op = { operationId: string; 'x-perm': string | string[]; 'x-errors': string[]; description: string; parameters?: Array<{ $ref?: string; name?: string; in?: string }>; requestBody?: { content: Record<string, Media> }; responses: Record<string, { content?: Record<string, Media>; headers?: Json }> };
type Schema = Json & { properties?: Record<string, Schema>; required?: string[]; enum?: unknown[]; 'x-adds-to'?: string[]; pattern?: string };
type Doc = { info: { description: string }; paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const FILE = resolve(PACKAGE_ROOT, 'contract/fragments/auth-sso.openapi.json');
const DOC = JSON.parse(readFileSync(FILE, 'utf8')) as Doc;
const S = DOC.components.schemas;
const ops = Object.fromEntries(Object.entries(DOC.paths).flatMap(([path, o]) => Object.entries(o).map(([m, op]) => [op.operationId, { ...op, at: `${m.toUpperCase()} ${path}` }])));
const OPEN = JSON.parse(readFileSync(resolve(PACKAGE_ROOT, 'test/fixtures/auth-sso.open-operations.json'), 'utf8')) as { operations: Array<{ operationId: string; method: string; path: string }> };

const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
ajv.addSchema({ $id: 'f', components: DOC.components });
const valid = (name: string, v: unknown): boolean => ajv.validate({ $ref: `f#/components/schemas/${name}` }, v) as boolean;
const examplesOf = (o: Op, st: string) => Object.entries(o.responses[st]?.content?.['application/json']?.examples ?? {});

async function check(): Promise<{ code: number; out: string }> {
  const out: string[] = [];
  const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const code = await checkMain([FILE], { openOperationsFile: resolve(PACKAGE_ROOT, 'test/fixtures/auth-sso.open-operations.json') });
  l.mockRestore();
  e.mockRestore();
  return { code, out: out.join('\n') };
}

describe('T-P4-301 auth-sso 계약 조각 — 계약 검사 · 경로 · 권한', () => {
  it('계약 검사를 통과한다 — 공개 5개는 조각 허용 목록(fixtures/auth-sso.open-operations.json)으로', async () => {
    const r = await check();
    expect(r.out).toContain('계약 검사 통과 — operation 10개');
    expect(r.code).toBe(0);
  });
  it('[BH-login-022][BH-login-024] 권한 — 로그인 전 흐름만 공개, 인증 방식은 users, 메일은 settings(PERMS 바꾸지 않음)', () => {
    expect(Object.values(ops).map((o) => [o.at, o['x-perm']])).toEqual([
      ['GET /api/v1/auth/options', '@public'],
      ['GET /api/v1/auth/sso/start', '@public'],
      ['POST /api/v1/auth/sso/saml/acs', '@public'],
      ['GET /api/v1/auth/sso/oidc/callback', '@public'],
      ['POST /api/v1/auth/break-glass', '@public'],
      ['GET /api/v1/auth/policy', 'users'],
      ['PUT /api/v1/auth/policy', 'users'],
      ['GET /api/v1/org/mail', 'settings'],
      ['PUT /api/v1/org/mail', 'settings'],
      ['POST /api/v1/org/mail/test', 'settings'],
    ]);
    for (const o of Object.values(ops)) for (const p of [o['x-perm']].flat()) if (!p.startsWith('@')) expect(PERM_IDS as readonly string[]).toContain(p);
    expect(OPEN.operations.map((o) => o.operationId).sort()).toEqual(Object.values(ops).filter((o) => o['x-perm'] === '@public').map((o) => o.operationId).sort());
    // 공개 쓰기 둘은 행위자 확인 제외(로그인 전 · IdP 폼 POST) — 그 밖 쓰기는 모두 ActorId
    expect(ACTOR_EXEMPT_OPERATIONS.filter((e) => e.operationId in ops).map((e) => `${e.method} ${e.path}`)).toEqual(['POST /api/v1/auth/break-glass', 'POST /api/v1/auth/sso/saml/acs']);
    for (const id of ['authUpdatePolicy', 'orgUpdateMail', 'orgTestMail']) expect(ops[id]!.parameters!.map((p) => p.$ref), id).toContain('#/components/parameters/ActorId');
    for (const id of ['authUpdatePolicy', 'orgUpdateMail']) expect(ops[id]!.parameters!.map((p) => p.$ref), id).toContain('#/components/parameters/IfMatch');
  });
});

describe('T-P4-301 로그인 화면 · SSO 흐름', () => {
  it('[BH-login-019][BH-login-020] 공개 인증 방식은 모드 · 프로토콜 이름만 — 설정 칸(IdP 주소 · 발급자)을 싣지 않는다', () => {
    expect(Object.keys(S.AuthOptions!.properties!)).toEqual(['mode', 'protocol', 'protocolLabel']);
    expect(S.AuthOptions!.properties!.mode!.enum).toEqual([...AUTH_MODES]);
    expect(valid('AuthOptions', { mode: 'sso', protocol: 'saml', protocolLabel: 'SAML 2.0' })).toBe(true);
    expect(valid('AuthOptions', { mode: 'sso', protocol: 'saml', protocolLabel: 'SAML 2.0', entryUrl: 'https://x' })).toBe(false);
  });
  it('[BH-login-022] 시작 — ID만 모드는 409 sso_off · 흐름 행(state · nonce 해시 · 요청 ID · PKCE) · 흐름 쿠키(SameSite=None) · 같은 출처 returnTo', () => {
    const o = ops.authSsoStart!;
    expect(o['x-errors']).toEqual(['CONFLICT_STATE', 'VALIDATION_FORMAT', 'SERVER_INTERNAL']);
    expect(examplesOf(o, '409').map(([, e]) => e.value.detail)).toEqual([{ reason: 'sso_off' }]);
    for (const w of ['SHA-256', 'nonce', 'AuthnRequest ID', 'PKCE', 'SameSite=None', 'isSafeReturnPath', 'ssoFlowCheck', 'effectiveSsoProvider']) expect(o.description, w).toContain(w);
    expect(o.responses['200']!.headers).toHaveProperty('Set-Cookie');
    expect(valid('SsoStart', { protocol: 'saml', method: 'POST', url: 'https://sso.kda.local/saml', fields: { SAMLRequest: 'x', RelayState: 's' } })).toBe(true);
    expect(valid('SsoStart', { protocol: 'oidc', method: 'GET', url: 'http://idp', fields: null })).toBe(false);
  });
  it('[BH-login-004][BH-login-023] 돌아오기 — 서명 · 발급자 · 대상 · InResponseTo · nonce · 재생 막기 · 발급자 + 불변 식별자 연결(이메일 아님) · 실패는 오류 ID로 로그인 화면', () => {
    const saml = ops.authSsoSamlAcs!, oidc = ops.authSsoOidcCallback!;
    for (const w of ['서명', '발급자', 'Audience', 'InResponseTo', 'sso_seen', 'NameID', 'ssoLinkDecision', '이메일로 찾지 않는다', 'ssoAccountState', 'ssoFailPath', 'consumed_at', 'Origin 검사 제외']) expect(saml.description, w).toContain(w);
    for (const w of ['nonce', 'PKCE', 'iss', 'aud', 'sub', 'ssoFlowCheck', 'SSO_FORBIDDEN_ID_CLAIMS']) expect(oidc.description, w).toContain(w);
    for (const o of [saml, oidc]) {
      expect(Object.keys(o.responses['200']!.content!)).toEqual(['text/html']);
      expect(String(o.responses['200']!.content!['text/html']!.example)).toMatch(/^<!doctype html><meta http-equiv="refresh" content="0;url=\//);
      expect(String(o.responses['200']!.content!['text/html']!.example)).not.toMatch(/<script/i);
    }
    expect(saml.requestBody!.content).toHaveProperty('application/x-www-form-urlencoded');
  });
  it('[BH-login-024][BH-login-025][BH-login-026][BH-login-027] 비상 로그인 — 사유 필수 · 비밀번호 먼저 · 자격 없으면 AUTH_SSO_ONLY · 감사 · outbox 공지 같은 트랜잭션', () => {
    const o = ops.authBreakGlass!;
    expect(o['x-errors']).toEqual(expect.arrayContaining(['AUTH_SSO_ONLY', 'AUTH_INVALID_CREDENTIALS', 'AUTH_ACCOUNT_STOPPED', 'VALIDATION_REQUIRED_INPUT', 'CONFLICT_STATE', 'SERVER_AUDIT_FAILED']));
    expect(examplesOf(o, '400').find(([n]) => n === 'why')![1].value).toEqual({ code: 'VALIDATION_REQUIRED_INPUT', message: '비상 로그인 사유를 입력하세요', field: 'why' });
    expect(examplesOf(o, '403').find(([n]) => n === 'AUTH_SSO_ONLY')![1].value.message).toBe('지금은 SSO 로그인만 허용됩니다. 비상 로그인은 관리자만 할 수 있습니다');
    expect(examplesOf(o, '409').map(([, e]) => e.value.detail)).toEqual([{ reason: 'break_glass_off' }]);
    for (const w of ['비밀번호를 먼저 확인', 'breakGlassCheck', '관리자 비상 로그인', 'auth.break_glass', '같은 트랜잭션', 'breakGlassNotice', '/audit']) expect(o.description, w).toContain(w);
    // 본문 모양 = domain parseBreakGlass
    const body = { id: 'tadm', password: 'p', why: 'SSO 서버 응답 없음' };
    expect(valid('BreakGlassBody', body)).toBe(true);
    expect(parseBreakGlass(body).ok).toBe(true);
    expect(valid('BreakGlassBody', { id: 'tadm', password: 'p' })).toBe(false);
    expect(valid('BreakGlassResult', { ok: true, pwChangeRequired: true, pwChangeReason: 'expired' })).toBe(true);
  });
});

describe('T-P4-301 인증 방식 · 메일 설정 — 비밀값은 참조만', () => {
  const sso = { protocol: 'saml', entryUrl: 'https://sso.kda.local/saml', issuer: null, clientId: null, spEntityId: null, certRef: 'file:/run/secrets/idp.pem', clientSecretRef: null, idClaim: 'employee_no' };
  it('인증 방식 본문 · 응답 모양 = domain parseAuthPolicy · 프로토콜 목록 · 참조 칸 패턴이 값을 거절', () => {
    expect(valid('AuthPolicyBody', { mode: 'sso', sso: { protocol: 'saml', entryUrl: 'https://sso.kda.local' } })).toBe(true);
    expect(parseAuthPolicy({ mode: 'sso', sso: { protocol: 'saml', entryUrl: 'https://sso.kda.local' } }).ok).toBe(true);
    expect(valid('AuthPolicyBody', { mode: 'both', sso: { ...sso, certRef: '-----BEGIN CERTIFICATE-----' } })).toBe(false);
    expect(valid('AuthPolicyBody', { mode: 'both', sso: { ...sso, entryUrl: 'http://sso' } })).toBe(false);
    expect(valid('AuthPolicyBody', { mode: 'local', sso: null })).toBe(true);
    expect(S.AuthPolicy!.properties!.mode!.enum).toEqual([...AUTH_MODES]);
    expect((S.AuthPolicyBody!.properties!.sso as { oneOf: Schema[] }).oneOf[0]!.properties!.protocol!.enum).toEqual([...SSO_PROTOCOLS]);
    expect(valid('AuthPolicy', { mode: 'both', sso, breakGlassNets: [], pwMin: 9, pwDays: 90, lockFails: 5, lockMin: 10, idleMin: 30, warnMin: 5, rev: 1, updatedAt: null, updatedBy: null })).toBe(true);
  });
  it('[BH-login-020] SSO만으로 바꿀 때 비상 로그인 Admin이 없으면 409 no_break_glass_admin(목업 569줄 문구) · 저장 트랜잭션 안에서 다시 본다', () => {
    const o = ops.authUpdatePolicy!;
    const c = examplesOf(o, '409').find(([n]) => n === 'noBreakGlassAdmin')![1].value;
    expect(c).toEqual({ code: 'CONFLICT_STATE', message: 'SSO만 쓰려면 비상 로그인할 수 있는 관리자(ID · 비밀번호 계정, 사용 중)가 한 명 이상 있을 때만 바꿀 수 있습니다', detail: { reason: 'no_break_glass_admin' } });
    expect(examplesOf(o, '400').find(([n]) => n === 'ssoUrl')![1].value.message).toBe('SSO를 쓰려면 IdP 주소를 입력하세요');
    for (const w of ['canUseSsoOnly', '트랜잭션 안에서', '인증 방식 변경', 'authPolicyAuditWhy']) expect(o.description, w).toContain(w);
  });
  it('[F-779] 메일 설정 — 본문 = domain parseOrgMail · 비밀번호 칸 없음(참조만) · 테스트 발송 202 · 꺼져 있으면 409 mail_off', () => {
    const body = { host: 'mail.kda.go.kr', port: 587, security: 'starttls', from: 'neodb@kda.go.kr', user: 'neodb', passwordRef: 'env:SMTP_PASSWORD' };
    expect(valid('OrgMailBody', body)).toBe(true);
    expect(parseOrgMail(body).ok).toBe(true);
    expect(valid('OrgMailBody', { ...body, password: 'hunter2' })).toBe(false);
    expect(valid('OrgMailBody', { ...body, passwordRef: 'hunter2' })).toBe(false);
    expect(valid('OrgMailBody', { host: null })).toBe(true);
    expect(S.OrgMailBody!.properties!.security!.enum).toEqual([...SMTP_SECURITY, null]);
    expect(Object.keys(S.OrgMail!.properties!)).not.toContain('password');
    const t = ops.orgTestMail!;
    expect(Object.keys(t.responses)).toContain('202');
    expect(examplesOf(t, '409').find(([n]) => n === 'mailOff')![1].value.detail).toEqual({ reason: 'mail_off' });
    expect(t.description).toContain(MAIL_TEST_TOAST);
  });
  it('[BH-_shell-061][BH-login-029] /auth/me · 로그인 응답에 더하는 칸 — 세션 남은 시간 · 비밀번호 바꾸기 이유 · 기한 일수(앱 문서 대상)', () => {
    expect(S.MeAuthFields!['x-adds-to']).toEqual(['openapi.json#/components/schemas/Me']);
    expect(S.LoginAuthFields!['x-adds-to']).toEqual(['openapi.json#/components/schemas/LoginResult']);
    const app = JSON.parse(readFileSync(resolve(PACKAGE_ROOT, '../../apps/api/openapi/openapi.json'), 'utf8')) as Doc;
    for (const t of ['Me', 'LoginResult']) expect(app.components.schemas[t], t).toBeDefined();
    expect(valid('MeAuthFields', { auth: 'local', session: { idleMin: 30, warnMin: 5, absoluteExpiresAt: '2026-12-13T12:00:00Z' }, pwChangeReason: null, pwAgeDays: 12, pwDays: 90 })).toBe(true);
    expect(valid('MeAuthFields', { auth: 'sso', session: { idleMin: 30, warnMin: 5, absoluteExpiresAt: '2026-12-13T12:00:00Z' }, pwChangeReason: null, pwAgeDays: null, pwDays: 90 })).toBe(true);
    expect(valid('MeAuthFields', { auth: 'local', session: { idleMin: 30, warnMin: 5 }, pwChangeReason: null, pwAgeDays: 1, pwDays: 90 })).toBe(false);
    expect(valid('LoginAuthFields', { pwChangeReason: 'later', pwDays: 90 })).toBe(false);
  });
  it('[N-07] 조각 설명에 보안 원칙(발급자 + 불변 식별자 · 해시만 · 한 번만 · 참조만)과 앱 문서 몫(AUTH_SSO_ONLY · SESSION_PASSWORD_EXPIRED)을 적는다', () => {
    for (const w of ['발급자 + 불변 식별자', '해시만', '한 번만', '참조(file:/… · env:…)만', 'AUTH_SSO_ONLY', 'SESSION_PASSWORD_EXPIRED', '§4-13']) expect(DOC.info.description, w).toContain(w);
  });
});
