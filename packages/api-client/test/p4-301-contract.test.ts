import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { ACTOR_EXEMPT_OPERATIONS, AUTH_MODES, AUTH_POLICY_CONFLICT_TEXT, MAIL_TEST_TOAST, ssoReturnHtml, SSO_RETURN_HEADERS, SSO_START_HEADERS, httpStatusOf, parseAuthPolicy, parseBreakGlass, parseOrgMail, SMTP_SECURITY, SSO_PROTOCOLS } from '@neodb/domain';
import { authPolicySavePlan, PERM_IDS } from '@neodb/rules';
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
  it('[BH-login-022] 돌아오기 HTML — 출력 직전 경로 재확인 · 속성 인코딩(domain ssoReturnHtml) · Cache-Control no-store · Referrer-Policy no-referrer, 시작도 no-store(TP4301-05)', () => {
    const saml = ops.authSsoSamlAcs!, oidc = ops.authSsoOidcCallback!, start = ops.authSsoStart!;
    for (const o of [saml, oidc]) {
      for (const w of ['ssoReturnHtml', '출력 직전', '속성 인코딩', 'SSO_RETURN_HEADERS']) expect(o.description, w).toContain(w);
      expect(o.responses['200']!.headers, o.operationId).toMatchObject({ 'Cache-Control': { schema: { const: SSO_RETURN_HEADERS['Cache-Control'] } }, 'Referrer-Policy': { schema: { const: SSO_RETURN_HEADERS['Referrer-Policy'] } } });
      const ex = String(o.responses['200']!.content!['text/html']!.example);
      const target = /url=([^"]*)">$/.exec(ex)![1]!.replaceAll('&amp;', '&');
      expect(ex).toBe(ssoReturnHtml(target));
    }
    expect(start.responses['200']!.headers).toMatchObject({ 'Cache-Control': { schema: { const: SSO_START_HEADERS['Cache-Control'] } } });
    expect(start.description).toContain('SSO_START_HEADERS');
  });
  it('첫 SSO 연결은 SSO 계정만 · UserInfo sub = 검증된 ID 토큰 sub(TP4301-02)', () => {
    for (const o of [ops.authSsoSamlAcs!, ops.authSsoOidcCallback!]) expect(o.description, o.operationId).toContain('local_account');
    for (const w of ['oidcUserInfoSubOk', 'subject_mismatch', '검증된 ID 토큰 sub']) expect(ops.authSsoOidcCallback!.description, w).toContain(w);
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
    // 수정 4(TP4301-R03 남은 몫) — 저장 경로는 앞뒤 공백을 다듬지 않고 400: 본문 모양(스키마)과 domain 검사 모두 거절
    for (const bad of [' https://sso.kda.local/saml', 'https://sso.kda.local/saml ', 'https://sso.kda.local/sa ml']) {
      expect(valid('AuthPolicyBody', { mode: 'both', sso: { ...sso, entryUrl: bad } }), JSON.stringify(bad)).toBe(false);
      expect(parseAuthPolicy({ mode: 'both', sso: { ...sso, entryUrl: bad } }), JSON.stringify(bad)).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.entryUrl' });
    }
    expect(valid('AuthPolicyBody', { mode: 'local', sso: null })).toBe(true);
    expect(S.AuthPolicy!.properties!.mode!.enum).toEqual([...AUTH_MODES]);
    expect((S.AuthPolicyBody!.properties!.sso as { oneOf: Schema[] }).oneOf[0]!.properties!.protocol!.enum).toEqual([...SSO_PROTOCOLS]);
    expect(valid('AuthPolicy', { mode: 'both', sso, breakGlassNets: [], pwMin: 9, pwDays: 90, lockFails: 5, lockMin: 10, idleMin: 30, warnMin: 5, rev: 1, updatedAt: null, updatedBy: null })).toBe(true);
  });
  it('수정 5(TP4301-R03) — 저장 경로 PUT /auth/policy: 앞뒤 공백 IdP 주소는 HTTP 400 · 오류 칸 sso.entryUrl(계약의 400 응답 · ApiError 모양 · 저장 값 없음)', () => {
    const put = ops.authUpdatePolicy!;
    expect(put.at).toBe('PUT /api/v1/auth/policy');
    for (const bad of [' https://sso.kda.local/saml', 'https://sso.kda.local/saml ', '\thttps://sso.kda.local/saml', 'https://sso.kda.local/saml\n']) {
      const body = { mode: 'both', sso: { ...sso, entryUrl: bad } };
      expect(valid('AuthPolicyBody', body), JSON.stringify(bad)).toBe(false);
      const plan = authPolicySavePlan(body, { NEODB_PUBLIC_URL: 'https://neodb.kda.local' });
      expect(plan, JSON.stringify(bad)).toMatchObject({ ok: false, status: 400, error: { code: 'VALIDATION_FORMAT', field: 'sso.entryUrl' } });
      expect(plan).not.toHaveProperty('store');
      if (plan.ok) continue;
      expect(httpStatusOf(plan.error.code)).toBe(400);
      expect(put['x-errors']).toContain(plan.error.code);
      expect(put.responses[String(plan.status)], '계약의 400 응답').toBeDefined();
      expect(valid('ApiError', plan.error), JSON.stringify(plan.error)).toBe(true);
    }
    // 400 응답 예시에 sso.entryUrl 칸이 있다(화면이 이 칸에 오류를 붙인다)
    expect(examplesOf(put, '400').some(([, e]) => e.value.field === 'sso.entryUrl')).toBe(true);
  });
  it('[BH-login-020] SSO만으로 바꿀 때 비상 로그인 Admin이 없으면 409 no_break_glass_admin(목업 569줄 문구) · 저장 트랜잭션 안에서 다시 본다', () => {
    const o = ops.authUpdatePolicy!;
    const c = examplesOf(o, '409').find(([n]) => n === 'noBreakGlassAdmin')![1].value;
    expect(c).toEqual({ code: 'CONFLICT_STATE', message: 'SSO만 쓰려면 비상 로그인할 수 있는 관리자(ID · 비밀번호 계정, 사용 중)가 한 명 이상 있을 때만 바꿀 수 있습니다', detail: { reason: 'no_break_glass_admin' } });
    expect(examplesOf(o, '400').find(([n]) => n === 'ssoUrl')![1].value.message).toBe('SSO를 쓰려면 IdP 주소를 입력하세요');
    for (const w of ['canUseSsoOnly', '트랜잭션 안에서', '인증 방식 변경', 'authPolicyAuditWhy']) expect(o.description, w).toContain(w);
  });
  it('[BH-login-020] 지정 관리자 · 허용망 · 2단계 인증 — 계약 설명(D-136 ① · F-1375) · SSO 설정이 모자라면 409 sso_config_incomplete(TP4301-03)', () => {
    const o = ops.authUpdatePolicy!, bg = ops.authBreakGlass!;
    for (const w of ['local 인증 Admin', '빈 목록 = 제한 없음', '2단계 인증 없음', 'F-1375', '사용 기한 지남', '임시 비밀번호', '잠김']) expect(bg.description, w).toContain(w);
    for (const w of ['사용 기한 지남', '임시 비밀번호', '잠김', 'ssoPolicySaveCheck', 'spEntityId', 'NEODB_PUBLIC_URL']) expect(o.description, w).toContain(w);
    const c = examplesOf(o, '409').find(([n]) => n === 'ssoConfigIncomplete')![1].value;
    expect(c).toEqual({ code: 'CONFLICT_STATE', message: AUTH_POLICY_CONFLICT_TEXT.sso_config_incomplete, detail: { reason: 'sso_config_incomplete' } });
  });
  it('비밀값 참조 범위 — 비밀 폴더(NEODB_SECRETS_DIR) 아래 파일 · 정해진 환경 변수 이름만(D-136 ③ · TP4301-04)', () => {
    for (const o of [ops.authUpdatePolicy!, ops.orgUpdateMail!]) for (const w of ['secretRefScope', 'NEODB_SECRETS_DIR', 'NEODB_SECRET_', 'SMTP_PASSWORD']) expect(o.description, `${o.operationId} ${w}`).toContain(w);
    expect(DOC.info.description).toContain('secretRefScope');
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
  it('[F-779] 테스트 발송은 Idempotency-Key — 같은 키 재시도는 처음 넣은 줄을 그대로(TP4301-07)', () => {
    const t = ops.orgTestMail!;
    expect(t.parameters!.map((p) => p.$ref)).toEqual(expect.arrayContaining(['#/components/parameters/IdempotencyKey', '#/components/parameters/ActorId']));
    expect(t['x-errors']).toContain('VALIDATION_REQUIRED_INPUT');
    expect(examplesOf(t, '400').find(([n]) => n === 'idem')![1].value).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'Idempotency-Key' });
    for (const w of ['mailTestRef', 'Idempotency-Key', '처음 넣은 줄']) expect(t.description, w).toContain(w);
  });
  it('[F-779] 테스트 발송 재시도 키는 (사용자 · operation · Idempotency-Key) — 받는 주소 제외, 주소가 바뀐 재시도도 처음 to(TP4301-R07 · F-1383)', () => {
    for (const w of ['mailTestBizKey', 'operation', '받는 주소는 키에 넣지 않는다', '처음 to']) expect(ops.orgTestMail!.description, w).toContain(w);
  });
  it('SSO 흐름 · 재생 막기 기록 보관 — 소비 · 만료 행 지우는 때 · sso_seen 보관 기간(TP4301-06)', () => {
    for (const w of ['pkce_verifier', '지운다', 'sso_seen', '보관']) expect(ops.authSsoStart!.description + ops.authSsoSamlAcs!.description, w).toContain(w);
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
