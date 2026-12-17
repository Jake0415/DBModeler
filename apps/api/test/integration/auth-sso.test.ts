import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, count, desc, eq, inArray, like, ne, sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { apiError, AUTH_POLICY_CONFLICT_TEXT, AUTH_POLICY_DEFAULTS, SSO_ERROR_ID_RE } from '@neodb/domain';
import { SESSION_COOKIE } from '../../src/auth/session.service.js';
import { fakeOidc, samlResponse, testKey } from '../auth/sso-fixtures.js';
import { sameDriveTmpdir } from '../fixtures/secret-tmp.js';
import { PW, PW2, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P4-302 통합 — SSO(SAML · OIDC) 시작 · 돌아오기 · 계정 연결 · 실패 돌아오기(오류 ID) · 비상 로그인 · SSO 전용 모드 거절 · 비밀번호 기한 · 세션 남은 시간 · 인증 방식 저장.
 * 모의 IdP 없이: SAML 응답은 시험 안에서 서명하고, OIDC IdP는 전역 fetch를 가짜 응답으로 바꿔 흉내 낸다. 화면 · 모의 IdP E2E는 304 · 307.
 */
const PUBLIC = 'https://neodb.kda.test';
const ACS = `${PUBLIC}/api/v1/auth/sso/saml/acs`;
const SAML_ISS = 'https://idp.kda.test/saml', SP = 'https://neodb.kda.test/sp';
const OIDC_ISS = 'https://oidc.kda.test/realms/kda';
const posix = (p: string) => p.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '');
const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const idp = testKey('k1'), forger = testKey('k1');

let pg: TestPg;
let api: TestApi;
let secrets: string;
const prevEnv = { ...process.env };
const realFetch = globalThis.fetch;
const oidc = fakeOidc(OIDC_ISS, 'neodb', idp);

type PolicyRow = typeof schema.authPolicy.$inferInsert;
async function setPolicy(p: Partial<PolicyRow>) {
  const v: PolicyRow = {
    id: 1, mode: 'local', ssoProtocol: null, ssoEntryUrl: null, ssoIssuer: null, ssoClientId: null, ssoSpEntityId: null, ssoCertRef: null, ssoClientSecretRef: null, ssoIdClaim: null,
    breakGlassNets: [], rev: 1, ...p,
  };
  await pg.db.insert(schema.authPolicy).values(v).onConflictDoUpdate({ target: schema.authPolicy.id, set: { ...v, id: undefined } as never });
}
const samlPolicy = (mode: 'both' | 'sso' = 'sso', extra: Partial<PolicyRow> = {}) => setPolicy({
  mode, ssoProtocol: 'saml', ssoEntryUrl: 'https://idp.kda.test/sso', ssoIssuer: SAML_ISS, ssoSpEntityId: SP, ssoCertRef: `file:${posix(join(secrets, 'idp.pem'))}`, ssoIdClaim: 'employee_no', ...extra,
});
const oidcPolicy = () => setPolicy({ mode: 'both', ssoProtocol: 'oidc', ssoEntryUrl: OIDC_ISS, ssoIssuer: OIDC_ISS, ssoClientId: 'neodb', ssoClientSecretRef: 'env:NEODB_SSO_TEST_SECRET', ssoIdClaim: null });

const inject = (o: Parameters<TestApi['app']['inject']>[0]) => api.app.inject(o);
const flowCookieOf = (res: { cookies: Array<{ name: string; value: string }> }) => res.cookies.find((c) => c.name === 'neodb_sso')?.value;
const sessionOf = (res: { cookies: Array<{ name: string; value: string }> }) => res.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? null;
/** 돌아오기 HTML의 이동할 곳(속성 인코딩을 푼 값) */
const target = (html: string) => /content="0;url=([^"]*)"/.exec(html)?.[1]?.replace(/&amp;/g, '&') ?? '';

async function startSaml(returnTo?: string, session?: string) {
  const res = await inject({ method: 'GET', url: `/api/v1/auth/sso/start${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ''}`, ...(session ? { cookies: { [SESSION_COOKIE]: session } } : {}) });
  const body = res.json() as { url: string; method: string; protocol: string; fields: unknown };
  const u = new URL(body.url);
  const xml = inflateRawSync(Buffer.from(u.searchParams.get('SAMLRequest')!, 'base64')).toString('utf8');
  return { res, body, state: u.searchParams.get('RelayState')!, requestId: /ID="([^"]+)"/.exec(xml)![1]!, cookie: flowCookieOf(res)! };
}
const acs = (resp: string, relay: string, cookie: string | undefined, headers: Record<string, string> = {}) => inject({
  method: 'POST', url: '/api/v1/auth/sso/saml/acs', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
  payload: new URLSearchParams({ SAMLResponse: resp, RelayState: relay }).toString(), ...(cookie ? { cookies: { neodb_sso: cookie } } : {}),
});
const assertion = (f: { requestId: string }, subject: string, attrs: Record<string, string> = {}, key = idp) =>
  samlResponse(key, { issuer: SAML_ISS, audience: SP, acsUrl: ACS, inResponseTo: f.requestId, subject, attrs });
const lastAudit = async (act: string) => (await pg.db.select().from(schema.auditEvents).where(eq(schema.auditEvents.act, act)).orderBy(desc(schema.auditEvents.id)).limit(1))[0];
const links = (userId: string) => pg.db.select().from(schema.ssoLinks).where(eq(schema.ssoLinks.userId, userId));
const sessionsOf = async (userId: string) => (await pg.db.select({ n: count() }).from(schema.sessions).where(eq(schema.sessions.userId, userId)))[0]!.n;
const auditCount = async (act: string) => (await pg.db.select({ n: count() }).from(schema.auditEvents).where(eq(schema.auditEvents.act, act)))[0]!.n;
const outboxCount = async () => (await pg.db.select({ n: count() }).from(schema.outboxEvents).where(eq(schema.outboxEvents.topic, 'auth.break_glass')))[0]!.n;

beforeAll(async () => {
  secrets = join(sameDriveTmpdir('neodb-sso-it-'), 'secrets'); // 드라이브 없는 참조(posix)가 같은 파일을 가리키게 — 현재 드라이브에
  mkdirSync(secrets);
  writeFileSync(join(secrets, 'idp.pem'), idp.publicPem);
  Object.assign(process.env, { NEODB_SECRETS_DIR: posix(secrets), NEODB_PUBLIC_URL: PUBLIC, NEODB_SSO_TEST_SECRET: 'oidc-secret' });
  delete process.env.NEODB_PW_DAYS;
  // OIDC IdP 흉내 — 그 IdP 주소만 가짜 응답, 나머지는 실제 fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return url.startsWith(OIDC_ISS) ? oidc.fetch(url, init ?? {}) : realFetch(input, init);
  }) as typeof fetch;
  pg = await startMigratedPg();
  api = await startApi(appUrl(pg));
  await addUser(pg.db, { id: 'adm1', roles: ['admin'] });
  await addUser(pg.db, { id: 'adm2', roles: ['admin'] });
  await addUser(pg.db, { id: 'loc1' });
  for (const id of ['sso1', 'sso2', 'ssostop']) {
    await addUser(pg.db, { id, status: id === 'ssostop' ? 'stopped' : 'active' });
    await pg.db.update(schema.users).set({ auth: 'sso', pwHash: null }).where(eq(schema.users.id, id));
  }
});
afterAll(async () => {
  globalThis.fetch = realFetch;
  for (const k of ['NEODB_SECRETS_DIR', 'NEODB_PUBLIC_URL', 'NEODB_SSO_TEST_SECRET', 'NEODB_PW_DAYS']) if (prevEnv[k] === undefined) delete process.env[k]; else process.env[k] = prevEnv[k];
  await api?.close();
  await pg?.stop();
  rmSync(join(secrets, '..'), { recursive: true, force: true });
});

describe('통합: 로그인 화면 인증 방식 · SSO 시작', () => {
  beforeEach(() => setPolicy({ mode: 'local' }));

  it('[BH-login-019] GET /auth/options — 행이 없거나 ID만이면 local, SSO면 모드 · 프로토콜 이름만(IdP 주소 · 발급자 없음)', async () => {
    expect((await inject({ method: 'GET', url: '/api/v1/auth/options' })).json()).toEqual({ mode: 'local', protocol: null, protocolLabel: null });
    await samlPolicy('sso');
    const r = await inject({ method: 'GET', url: '/api/v1/auth/options' });
    expect(r.json()).toEqual({ mode: 'sso', protocol: 'saml', protocolLabel: 'SAML 2.0' });
    expect(r.body).not.toContain('idp.kda.test');
  });

  it('[BH-login-022] 시작 — 흐름 쿠키(httpOnly · Secure · SameSite=None · 경로 /api/v1/auth/sso) · no-store · 흐름 행에는 state 해시만', async () => {
    await samlPolicy('both');
    const f = await startSaml('/model?area=rq');
    expect(f.res.statusCode).toBe(200);
    expect(f.res.headers['cache-control']).toBe('no-store');
    expect(f.body).toMatchObject({ protocol: 'saml', method: 'GET', fields: null });
    const c = f.res.cookies.find((x) => x.name === 'neodb_sso')!;
    expect(c).toMatchObject({ httpOnly: true, secure: true, sameSite: 'None', path: '/api/v1/auth/sso', maxAge: 600 });
    const [row] = await pg.db.select().from(schema.ssoFlows).where(eq(schema.ssoFlows.stateHash, sha(f.state)));
    expect(row).toMatchObject({ protocol: 'saml', bindHash: sha(f.cookie), requestId: f.requestId, returnTo: '/model?area=rq', consumedAt: null });
  });

  it('[BH-login-022] ID만이면 409 sso_off · 같은 출처 경로가 아닌 returnTo는 400 VALIDATION_FORMAT', async () => {
    const off = await inject({ method: 'GET', url: '/api/v1/auth/sso/start' });
    expect(off.statusCode).toBe(409);
    expect(off.json()).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'sso_off' } });
    await samlPolicy('both');
    for (const bad of ['//evil.test/x', 'https://evil.test', '/login?x=1']) {
      const r = await inject({ method: 'GET', url: `/api/v1/auth/sso/start?returnTo=${encodeURIComponent(bad)}` });
      expect(r.statusCode, bad).toBe(400);
      expect(r.json()).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'returnTo' });
    }
  });
});

describe('통합: SAML 돌아오기 · 계정 연결', () => {
  beforeAll(() => samlPolicy('both'));

  it('[BH-login-022] 첫 SSO 로그인 — SSO 계정은 연결 클레임으로 한 번 연결 · 세션 · 감사 · 이동 HTML(no-store · no-referrer)', async () => {
    const f = await startSaml('/model?area=rq');
    const r = await acs(assertion(f, 'p-sso1', { employee_no: 'SSO1' }), f.state, f.cookie, { origin: 'https://idp.kda.test' });
    expect(r.statusCode).toBe(200); // IdP 사이트의 폼 POST — 출처 검사 제외
    expect(r.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['referrer-policy']).toBe('no-referrer');
    expect(target(r.body)).toBe('/model?area=rq');
    expect(r.body).not.toMatch(/<script/i);
    const sid = sessionOf(r)!;
    expect(sid).toBeTruthy();
    expect(r.cookies.find((c) => c.name === 'neodb_sso')?.value).toBe(''); // 흐름 쿠키 지움
    expect(await links('sso1')).toMatchObject([{ issuer: SAML_ISS, subject: 'p-sso1' }]);
    const me = await api.me(sid);
    expect(me.body).toMatchObject({ id: 'sso1', auth: 'sso', pwChangeReason: null, pwAgeDays: null, pwChangeRequired: false });
    expect((await lastAudit('SSO 로그인'))).toMatchObject({ actorId: 'sso1', result: 'ok', why: '처음 연결' });
  });

  it('[BH-login-022] 다음 로그인은 발급자 + 불변 식별자 연결로 — 연결 클레임이 다른 계정을 가리켜도 연결된 계정', async () => {
    const f = await startSaml();
    const r = await acs(assertion(f, 'p-sso1', { employee_no: 'SSO2' }), f.state, f.cookie);
    expect(target(r.body)).toBe('/');
    expect((await api.me(sessionOf(r)!)).body).toMatchObject({ id: 'sso1' });
    expect(await links('sso2')).toEqual([]);
  });

  it('[BH-login-022] TP4302-04 세션 고정 — 시작 때 실려 온 기존 세션은 ACS POST에 세션 쿠키가 없어도(SameSite=Lax) 성공 트랜잭션에서 폐기', async () => {
    const old = (await api.login('loc1', PW)).cookie!;
    expect((await api.me(old)).status).toBe(200);
    const f = await startSaml('/', old);
    // 흐름 쿠키는 기존 세션 토큰 원문을 싣지 않는다
    expect(f.cookie).not.toContain(old);
    // 실패한 돌아오기(서명 위조)는 기존 세션을 건드리지 않는다
    const bad = await startSaml('/', old);
    expect(sessionOf(await acs(assertion(bad, 'p-sso1', { employee_no: 'SSO1' }, forger), bad.state, bad.cookie))).toBeNull();
    expect((await api.me(old)).status).toBe(200);
    const r = await acs(assertion(f, 'p-sso1', { employee_no: 'SSO1' }), f.state, f.cookie);
    const sid = sessionOf(r)!;
    expect(sid).toBeTruthy();
    expect(sid).not.toBe(old);
    expect((await api.me(old)).status).toBe(401);
    expect(await pg.db.select().from(schema.sessions).where(eq(schema.sessions.id, sha(old)))).toEqual([]);
    expect((await api.me(sid)).body).toMatchObject({ id: 'sso1' });
  });

  it('[BH-login-023] 재생 — 같은 RelayState(흐름)를 다시 쓰면 실패 배너 + 오류 ID, 원인 replay는 감사에만', async () => {
    const f = await startSaml();
    const resp = assertion(f, 'p-sso1', { employee_no: 'SSO1' });
    expect(sessionOf(await acs(resp, f.state, f.cookie))).toBeTruthy();
    const again = await acs(resp, f.state, f.cookie);
    expect(sessionOf(again)).toBeNull();
    const t = target(again.body);
    expect(t).toMatch(/^\/login\?fail=1&err=E-\d{8}-[A-Z0-9]+$/);
    expect(again.body).not.toContain('replay');
    const err = t.split('err=')[1]!;
    expect(SSO_ERROR_ID_RE.test(err)).toBe(true);
    expect(await lastAudit('SSO 로그인 실패')).toMatchObject({ result: 'denied', why: `replay · 오류 ID ${err}` });
  });

  it('[BH-login-023] 다른 브라우저(흐름 쿠키 없음 · 다름) · 없는 state는 state', async () => {
    const f = await startSaml();
    for (const c of [undefined, 'other-cookie']) {
      const r = await acs(assertion(f, 'p-sso1', { employee_no: 'SSO1' }), f.state, c);
      expect(target(r.body)).toMatch(/^\/login\?fail=1&err=/);
      expect((await lastAudit('SSO 로그인 실패'))!.why).toMatch(/^state · /);
    }
    const r = await acs(assertion(f, 'p-sso1'), 'no-such-state', f.cookie);
    expect(target(r.body)).toMatch(/^\/login\?fail=1/);
  });

  it('[BH-login-023] 서명 위조는 signature — 세션 없음, 흐름은 소비돼 다시 쓸 수 없다', async () => {
    const f = await startSaml();
    const r = await acs(assertion(f, 'p-sso1', { employee_no: 'SSO1' }, forger), f.state, f.cookie);
    expect(sessionOf(r)).toBeNull();
    expect((await lastAudit('SSO 로그인 실패'))!.why).toMatch(/^signature · /);
    const [row] = await pg.db.select().from(schema.ssoFlows).where(eq(schema.ssoFlows.stateHash, sha(f.state)));
    expect(row!.consumedAt).not.toBeNull();
  });

  it('[BH-login-023] local 계정은 연결 클레임으로 자동 연결하지 않는다(local_account) · 이메일 속성으로 찾지 않는다(unlinked)', async () => {
    let f = await startSaml();
    let r = await acs(assertion(f, 'p-loc1', { employee_no: 'loc1' }), f.state, f.cookie);
    expect(sessionOf(r)).toBeNull();
    expect((await lastAudit('SSO 로그인 실패'))!.why).toMatch(/^local_account · /);
    expect(await links('loc1')).toEqual([]);
    f = await startSaml();
    r = await acs(assertion(f, 'p-mail', { mail: 'sso2@example.test', email: 'sso2@example.test' }), f.state, f.cookie);
    expect(sessionOf(r)).toBeNull();
    expect((await lastAudit('SSO 로그인 실패'))!.why).toMatch(/^unlinked · /);
  });

  it('[BH-login-022] 관리자가 미리 넣은 연결 행이면 local 계정도 SSO로 — 로컬 실패 횟수 · 잠금은 그대로', async () => {
    await pg.db.insert(schema.ssoLinks).values({ issuer: SAML_ISS, subject: 'p-loc1-pre', userId: 'loc1' });
    await pg.db.update(schema.users).set({ fails: 3 }).where(eq(schema.users.id, 'loc1'));
    const f = await startSaml();
    const r = await acs(assertion(f, 'p-loc1-pre'), f.state, f.cookie);
    expect((await api.me(sessionOf(r)!)).body).toMatchObject({ id: 'loc1', auth: 'local' });
    expect((await pg.db.select({ fails: schema.users.fails }).from(schema.users).where(eq(schema.users.id, 'loc1')))[0]!.fails).toBe(3);
  });

  it('[BH-login-023] 중지 계정 — /login?fail=stopped(본인 확인 뒤라 문구를 보인다)', async () => {
    await pg.db.insert(schema.ssoLinks).values({ issuer: SAML_ISS, subject: 'p-stop', userId: 'ssostop' });
    const f = await startSaml();
    const r = await acs(assertion(f, 'p-stop'), f.state, f.cookie);
    expect(target(r.body)).toMatch(/^\/login\?fail=stopped&err=E-/);
    expect(await lastAudit('SSO 로그인 실패')).toMatchObject({ actorId: 'ssostop', why: expect.stringMatching(/^stopped · /) });
  });

  it('[BH-login-023] 같은 계정 · 같은 발급자에 다른 식별자가 이미 연결 — link_conflict', async () => {
    const f = await startSaml();
    const r = await acs(assertion(f, 'p-sso1-new', { employee_no: 'sso1' }), f.state, f.cookie);
    expect(sessionOf(r)).toBeNull();
    expect((await lastAudit('SSO 로그인 실패'))!.why).toMatch(/^link_conflict · /);
  });

  it('[BH-login-023] 시작한 뒤 ID만으로 바뀌면 mode_off', async () => {
    const f = await startSaml();
    await setPolicy({ mode: 'local' });
    const r = await acs(assertion(f, 'p-sso1'), f.state, f.cookie);
    expect(target(r.body)).toMatch(/^\/login\?fail=1/);
    expect((await lastAudit('SSO 로그인 실패'))!.why).toMatch(/^mode_off · /);
    await samlPolicy('both');
  });
});

describe('통합: 흐름 행 · 재생 기록 정리', () => {
  it('[BH-login-023] expires_at이 지난 흐름 · 재생 기록만 지운다(남은 동안은 replay · expired 판정에 쓴다)', async () => {
    const old = new Date(Date.now() - 3600_000), oldEnd = new Date(Date.now() - 3000_000);
    await pg.db.insert(schema.ssoFlows).values({ stateHash: 'purge-old', protocol: 'saml', bindHash: 'b', requestId: '_r', createdAt: old, expiresAt: oldEnd });
    await pg.db.insert(schema.ssoSeen).values([{ issuer: 'i', assertionId: 'purge-old', expiresAt: oldEnd }, { issuer: 'i', assertionId: 'purge-live', expiresAt: new Date(Date.now() + 3600_000) }]);
    const live = await startSamlAfter();
    const { SsoService } = await import('../../src/auth/sso.service.js');
    const n = await api.app.get(SsoService).purgeExpired();
    expect(n.flows).toBeGreaterThanOrEqual(1);
    expect(n.seen).toBeGreaterThanOrEqual(1);
    expect(await pg.db.select().from(schema.ssoFlows).where(eq(schema.ssoFlows.stateHash, 'purge-old'))).toEqual([]);
    expect(await pg.db.select().from(schema.ssoFlows).where(eq(schema.ssoFlows.stateHash, sha(live)))).toHaveLength(1);
    expect((await pg.db.select().from(schema.ssoSeen).where(eq(schema.ssoSeen.issuer, 'i'))).map((r) => r.assertionId)).toEqual(['purge-live']);
  });
  const startSamlAfter = async () => {
    await samlPolicy('both');
    return (await startSaml()).state;
  };
});

describe('통합: OIDC 돌아오기', () => {
  beforeAll(() => oidcPolicy());
  const startOidc = async () => {
    const res = await inject({ method: 'GET', url: '/api/v1/auth/sso/start' });
    const u = new URL((res.json() as { url: string }).url);
    return { state: u.searchParams.get('state')!, nonce: u.searchParams.get('nonce')!, challenge: u.searchParams.get('code_challenge')!, cookie: flowCookieOf(res)! };
  };
  const cb = (q: Record<string, string>, cookie?: string) => inject({ method: 'GET', url: `/api/v1/auth/sso/oidc/callback?${new URLSearchParams(q)}`, ...(cookie ? { cookies: { neodb_sso: cookie } } : {}) });

  it('[BH-login-022] 코드 + PKCE · nonce — sso2 처음 연결 · 같은 state 두 번째는 replay(PKCE 검증값은 지워짐)', async () => {
    const f = await startOidc();
    oidc.nonce = f.nonce;
    oidc.idClaims = (c) => ({ ...c, sub: 'oidc-sso2', preferred_username: 'SSO2' });
    const r = await cb({ code: 'c1', state: f.state }, f.cookie);
    expect(r.headers['referrer-policy']).toBe('no-referrer');
    expect(target(r.body)).toBe('/');
    expect((await api.me(sessionOf(r)!)).body).toMatchObject({ id: 'sso2', auth: 'sso' });
    expect(oidc.lastToken?.get('code_verifier')).toBeTruthy();
    const [row] = await pg.db.select().from(schema.ssoFlows).where(eq(schema.ssoFlows.stateHash, sha(f.state)));
    expect(row).toMatchObject({ pkceVerifier: null });
    expect(row!.nonceHash).toBe(sha(f.nonce));
    const again = await cb({ code: 'c1', state: f.state }, f.cookie);
    expect(sessionOf(again)).toBeNull();
    expect((await lastAudit('SSO 로그인 실패'))!.why).toMatch(/^replay · /);
  });

  it('[BH-login-023] nonce가 이 흐름 것이 아니면 nonce · IdP 오류 쿼리는 idp_error', async () => {
    let f = await startOidc();
    oidc.nonce = 'someone-elses-nonce';
    expect(sessionOf(await cb({ code: 'c2', state: f.state }, f.cookie))).toBeNull();
    expect((await lastAudit('SSO 로그인 실패'))!.why).toMatch(/^nonce · /);
    f = await startOidc();
    const r = await cb({ error: 'access_denied', error_description: '<script>', state: f.state }, f.cookie);
    expect(target(r.body)).toMatch(/^\/login\?fail=1/);
    expect(r.body).not.toContain('<script>');
    expect((await lastAudit('SSO 로그인 실패'))!.why).toMatch(/^idp_error · /);
  });
});

describe('통합: SSO 전용 모드 · 비상 로그인', () => {
  const bg = (body: unknown, o: { remoteAddress?: string } = {}) => inject({ method: 'POST', url: '/api/v1/auth/break-glass', payload: body as object, ...o });
  beforeEach(() => samlPolicy('sso'));

  it('[BH-login-020] SSO만 — 맞는 비밀번호여도 일반 로그인은 403 AUTH_SSO_ONLY, 틀리면 401 같은 문구 · 겸용이면 로그인', async () => {
    const ok = await api.login('loc1', PW);
    expect(ok.status).toBe(403);
    expect(ok.body).toEqual(apiError('AUTH_SSO_ONLY'));
    expect((await api.login('loc1', 'Wrong!pass99')).body).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
    await samlPolicy('both');
    expect((await api.login('loc1', PW)).status).toBe(200);
  });

  it('[BH-login-024] SSO만이 아니면 409 break_glass_off · [BH-login-025] 사유가 비면 400 VALIDATION_REQUIRED_INPUT field why', async () => {
    await samlPolicy('both');
    const off = await bg({ id: 'adm1', password: PW, why: 'SSO 장애' });
    expect(off.statusCode).toBe(409);
    expect(off.json()).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'break_glass_off' } });
    await samlPolicy('sso');
    const no = await bg({ id: 'adm1', password: PW, why: '   ' });
    expect(no.statusCode).toBe(400);
    expect(no.json()).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why', message: '비상 로그인 사유를 입력하세요' });
    expect((await bg({ id: 'adm1', password: PW, why: 'x'.repeat(201) })).statusCode).toBe(400);
  });

  it('[BH-login-026] Admin이 아니면 403 AUTH_SSO_ONLY(이유는 감사에만) · 틀린 비밀번호는 401 · 허용 경로 밖이면 403', async () => {
    const r = await bg({ id: 'loc1', password: PW, why: '급함' });
    expect(r.statusCode).toBe(403);
    expect(r.json()).toEqual(apiError('AUTH_SSO_ONLY'));
    expect(await lastAudit('비상 로그인 거절')).toMatchObject({ actorId: 'loc1', result: 'denied', why: 'not_admin · 급함' });
    expect((await bg({ id: 'adm1', password: 'Wrong!pass99', why: '급함' })).json()).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
    await samlPolicy('sso', { breakGlassNets: ['10.9.9.0/24'] });
    expect((await bg({ id: 'adm1', password: PW, why: '급함' }, { remoteAddress: '192.168.1.5' })).statusCode).toBe(403);
    expect((await lastAudit('비상 로그인 거절'))!.why).toMatch(/^network · /);
    expect((await bg({ id: 'adm1', password: PW, why: '급함' }, { remoteAddress: '10.9.9.7' })).statusCode).toBe(200);
  });

  it('[BH-login-027] 지정 관리자(local Admin) — 세션 · 감사 ‘관리자 비상 로그인’(사유) · outbox auth.break_glass(업무 키 = 감사 행 id) 한 트랜잭션', async () => {
    const r = await bg({ id: 'adm2', password: PW, why: 'SSO 서버 응답 없음' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ ok: true, pwChangeRequired: false, pwChangeReason: null });
    expect((await api.me(sessionOf(r)!)).body).toMatchObject({ id: 'adm2' });
    const a = (await lastAudit('관리자 비상 로그인'))!;
    expect(a).toMatchObject({ actorId: 'adm2', target: '시험 adm2 (adm2)', why: 'SSO 서버 응답 없음', kind: 'admin' });
    const [o] = await pg.db.select().from(schema.outboxEvents).where(and(eq(schema.outboxEvents.topic, 'auth.break_glass'), like(schema.outboxEvents.bizKey, `break-glass:${a.id}`)));
    expect(o!.payload).toMatchObject({ userId: 'adm2', name: '시험 adm2', why: 'SSO 서버 응답 없음', auditId: String(a.id) });
  });

  it('[BH-login-026] TP4302-01 실패 잠금 시간이 지난 Admin은 잠김이 아니다 — 시간 안은 잠김 응답, 관리자 잠금(시각 없음)은 자격 없음', async () => {
    await addUser(pg.db, { id: 'admlk', roles: ['admin'] });
    const lock = (until: Date | null) => pg.db.update(schema.users).set({ status: 'locked', fails: 5, lockUntil: until }).where(eq(schema.users.id, 'admlk'));
    try {
      await lock(new Date(Date.now() + 600_000));
      expect((await bg({ id: 'admlk', password: PW, why: '급함' })).json()).toMatchObject({ code: 'AUTH_ACCOUNT_LOCKED' });
      await lock(null);
      expect((await bg({ id: 'admlk', password: PW, why: '급함' })).json()).toEqual(apiError('AUTH_SSO_ONLY'));
      expect((await lastAudit('비상 로그인 거절'))!.why).toMatch(/^locked · /);
      await lock(new Date(Date.now() - 60_000));
      const r = await bg({ id: 'admlk', password: PW, why: 'SSO 장애' });
      expect(r.statusCode).toBe(200);
      const [u] = await pg.db.select().from(schema.users).where(eq(schema.users.id, 'admlk'));
      expect(u).toMatchObject({ status: 'active', fails: 0, lockUntil: null });
    } finally {
      // 뒤 시험(비상 Admin 재검사)의 local Admin 목록에서 빠지게
      await pg.db.update(schema.users).set({ auth: 'sso', status: 'active', lockUntil: null }).where(eq(schema.users.id, 'admlk'));
    }
  });

  it('[BH-login-020] TP4302-05 일반 로그인 — 정책을 읽은 뒤 SSO만으로 바뀌어 커밋되면 세션 만들기 직전 재확인으로 403 · 세션 없음', async () => {
    await samlPolicy('both');
    const before = await sessionsOf('loc1');
    const hook = api.interleave('after', /from "iam"\."auth_policy"/, () => samlPolicy('sso'));
    try {
      const r = await api.login('loc1', PW);
      expect(hook.fired).toBe(true);
      expect(r.status).toBe(403);
      expect(r.body).toEqual(apiError('AUTH_SSO_ONLY'));
    } finally {
      hook.off();
    }
    expect(await sessionsOf('loc1')).toBe(before);
  });

  it('[BH-login-026] TP4302-05 비상 로그인 — 자격을 본 뒤 허용 경로가 바뀌어 커밋되면 세션 없이 403(network) · 성공 감사 없음', async () => {
    const before = await sessionsOf('adm2'), okBefore = await auditCount('관리자 비상 로그인');
    const hook = api.interleave('after', /from "iam"\."auth_policy"/, () => samlPolicy('sso', { breakGlassNets: ['10.9.9.0/24'] }));
    try {
      const r = await bg({ id: 'adm2', password: PW, why: '경합' }, { remoteAddress: '192.168.1.5' });
      expect(hook.fired).toBe(true);
      expect(r.statusCode).toBe(403);
      expect(r.json()).toEqual(apiError('AUTH_SSO_ONLY'));
    } finally {
      hook.off();
    }
    expect((await lastAudit('비상 로그인 거절'))!.why).toBe('network · 경합');
    expect(await sessionsOf('adm2')).toBe(before);
    expect(await auditCount('관리자 비상 로그인')).toBe(okBefore);
  });

  it('[BH-login-027] TP4302-07 감사 · outbox 저장이 실패하면 500 — 새 세션 · 성공 감사 · outbox가 남지 않고 이 기기의 기존 세션은 그대로', async () => {
    await samlPolicy('both');
    const old = (await api.login('adm2', PW)).cookie!;
    await samlPolicy('sso');
    const cases = [
      { why: 'TP4302-07 감사 실패', code: 'SERVER_AUDIT_FAILED', ddl: sql.raw(`alter table audit.events add constraint tp4302_07 check (why is distinct from 'TP4302-07 감사 실패')`), drop: sql.raw('alter table audit.events drop constraint tp4302_07') },
      { why: 'TP4302-07 outbox 실패', code: 'SERVER_INTERNAL', ddl: sql.raw(`alter table outbox.events add constraint tp4302_07 check (payload->>'why' is distinct from 'TP4302-07 outbox 실패')`), drop: sql.raw('alter table outbox.events drop constraint tp4302_07') },
    ];
    for (const c of cases) {
      await pg.owner.db.execute(c.ddl);
      try {
        const sess = await sessionsOf('adm2'), okAudit = await auditCount('관리자 비상 로그인'), ob = await outboxCount();
        const r = await inject({ method: 'POST', url: '/api/v1/auth/break-glass', payload: { id: 'adm2', password: PW, why: c.why }, cookies: { [SESSION_COOKIE]: old } });
        expect(r.statusCode).toBe(500);
        expect(r.json()).toMatchObject({ code: c.code });
        expect(sessionOf(r)).toBeNull();
        expect(await sessionsOf('adm2')).toBe(sess);
        expect(await auditCount('관리자 비상 로그인')).toBe(okAudit);
        expect(await outboxCount()).toBe(ob);
        expect((await api.me(old)).status).toBe(200);
      } finally {
        await pg.owner.db.execute(c.drop);
      }
    }
  });

  it('[BH-login-027] TP4302-R01 같은 관리자의 동시 비상 로그인 2건 — 교착(40P01) 없이 차례로 둘 다 성공 · 세션 2 · 성공 감사 2 · outbox 2', async () => {
    const sess = await sessionsOf('adm1'), okAudit = await auditCount('관리자 비상 로그인'), ob = await outboxCount();
    // 사용자 행 잠금을 잡은 첫 요청 안에서 둘째 요청을 보내고, 둘째가 잠금 대기(Lock)에 들어갈 때까지 첫 요청을 붙잡아 둔다 —
    // 둘 다 공유 잠금이면 둘째는 기다리지 않고 지나가 자기 UPDATE에서 첫 요청의 공유 잠금을 기다린다(그 뒤 첫 요청 UPDATE에서 교착)
    let second: ReturnType<typeof bg> | null = null, sawWait = false;
    // [F-1413] 다른 DB 대기에 속지 않게 — 첫 요청 백엔드(p1 = 행 잠금을 쥔 채 이 훅에서 멈춘 트랜잭션)와, p1을 기다리는 둘째 요청 백엔드(pg_blocking_pids에 p1 · iam.users 문장)를 정확히 본다
    // (시험 계정은 다른 계정의 pg_stat_activity를 못 본다 — pg_locks만 쓴다) p1 = 지금 iam.users에 행 잠금 표(RowShare 이상)를 쥔 백엔드 = 훅에서 멈춘 첫 요청
    const usersLockers = async () => (await pg.owner.db.execute(sql`select distinct pid from pg_locks where granted and relation = 'iam.users'::regclass and pid <> pg_backend_pid()`)).rows as Array<{ pid: number }>;
    // 둘째 = iam.users 행 잠금 표를 쥐고(같은 문장 시작) p1 때문에 기다리는(not granted · pg_blocking_pids에 p1) 다른 백엔드
    const waitsOn = async (p1: number) => (await pg.owner.db.execute(sql`select count(*)::int as n from pg_locks w
      where not w.granted and w.pid <> ${p1} and ${p1} = any(pg_blocking_pids(w.pid))
        and exists (select 1 from pg_locks r where r.pid = w.pid and r.granted and r.relation = 'iam.users'::regclass)`)).rows[0] as { n: number };
    const hook = api.interleave('after', /from "iam"\."users" where .* for (share|no key update)/, async () => {
      const p = await usersLockers();
      expect(p).toHaveLength(1); // 이 시험의 첫 요청 트랜잭션 하나
      second = bg({ id: 'adm1', password: PW, why: '동시 2' });
      for (let i = 0; i < 100 && !sawWait; i++) {
        sawWait = (await waitsOn(p[0]!.pid)).n > 0;
        if (!sawWait) await new Promise((r) => setTimeout(r, 50));
      }
    });
    try {
      const first = await bg({ id: 'adm1', password: PW, why: '동시 1' });
      expect(hook.fired).toBe(true);
      expect(sawWait).toBe(true); // 둘째 요청이 실제로 첫 요청의 행 잠금을 기다렸다(경합이 일어났다)
      const r2 = await second!;
      expect([first.statusCode, r2.statusCode]).toEqual([200, 200]);
      expect(sessionOf(first)).not.toBe(sessionOf(r2));
    } finally {
      hook.off();
    }
    expect(await sessionsOf('adm1')).toBe(sess + 2);
    expect(await auditCount('관리자 비상 로그인')).toBe(okAudit + 2);
    expect(await outboxCount()).toBe(ob + 2);
  });

  it('[BH-login-026] SSO 계정 Admin · 임시 비밀번호 Admin은 자격 없음', async () => {
    await addUser(pg.db, { id: 'admtmp', roles: ['admin'], temp: true });
    const r = await bg({ id: 'admtmp', password: PW, why: '급함' });
    expect(r.statusCode).toBe(403);
    expect((await lastAudit('비상 로그인 거절'))!.why).toMatch(/^temp_password · /);
  });
});

describe('통합: 비밀번호 기한 · 세션 남은 시간', () => {
  beforeAll(() => setPolicy({ mode: 'local' }));

  it('[BH-login-029] 바꾼 지 90일이 지나면 로그인 응답 pwChangeReason expired · 변경 전용 세션 · 바꾸면 풀림', async () => {
    await addUser(pg.db, { id: 'old1' });
    await pg.db.update(schema.users).set({ pwAt: new Date(Date.now() - 91 * 86400000) }).where(eq(schema.users.id, 'old1'));
    const r = await api.login('old1', PW);
    expect(r.body).toEqual({ ok: true, pwChangeRequired: true, pwChangeReason: 'expired', pwDays: 90 });
    const sid = r.cookie!;
    const me = await api.me(sid);
    expect(me.body).toMatchObject({ pwChangeRequired: true, pwChangeReason: 'expired', pwAgeDays: 91, pwDays: 90 });
    // TP4302-06 기한 지남은 만료 전용 코드(임시 비밀번호는 SESSION_PASSWORD_CHANGE_REQUIRED — 아래 시험)
    const blocked = await api.call('GET', '/api/v1/notifications', { cookie: sid });
    expect(blocked.status).toBe(403);
    expect(blocked.body).toEqual(apiError('SESSION_PASSWORD_EXPIRED', { days: 90 }));
    const ch = await api.call('POST', '/api/v1/auth/password', { cookie: sid, body: { current: PW, next: PW2 } });
    expect(ch.status).toBe(200);
    expect((await api.me(ch.cookie!)).body).toMatchObject({ pwChangeRequired: false, pwChangeReason: null, pwAgeDays: 0 });
  });

  it('[BH-login-029] TP4302-06 임시 비밀번호 변경 전용 세션은 SESSION_PASSWORD_CHANGE_REQUIRED(기한 지남과 다른 코드)', async () => {
    await addUser(pg.db, { id: 'tmp29', temp: true });
    const r = await api.login('tmp29', PW);
    expect(r.body).toMatchObject({ pwChangeRequired: true, pwChangeReason: 'temp' });
    const blocked = await api.call('GET', '/api/v1/notifications', { cookie: r.cookie! });
    expect(blocked.status).toBe(403);
    expect(blocked.body).toEqual(apiError('SESSION_PASSWORD_CHANGE_REQUIRED'));
  });

  it('[BH-login-029] 기한 일수는 NEODB_PW_DAYS로 당길 수 있다', async () => {
    await addUser(pg.db, { id: 'old2' });
    await pg.db.update(schema.users).set({ pwAt: new Date(Date.now() - 3 * 86400000) }).where(eq(schema.users.id, 'old2'));
    process.env.NEODB_PW_DAYS = '2';
    try {
      expect((await api.login('old2', PW)).body).toMatchObject({ pwChangeReason: 'expired', pwDays: 2 });
    } finally {
      delete process.env.NEODB_PW_DAYS;
    }
  });

  it('[BH-login-004] /auth/me 세션 남은 시간 — 유휴 · 알림 분 · 절대 만료', async () => {
    const sid = (await api.login('adm1', PW)).cookie!;
    const me = (await api.me(sid)).body as { session: { idleMin: number; warnMin: number; absoluteExpiresAt: string }; auth: string };
    expect(me.auth).toBe('local');
    expect(me.session.idleMin).toBe(30);
    expect(me.session.warnMin).toBe(5);
    const [s] = await pg.db.select({ e: schema.sessions.expiresAt }).from(schema.sessions).where(eq(schema.sessions.id, sha(sid)));
    expect(me.session.absoluteExpiresAt).toBe(s!.e.toISOString());
  });

  // F-1502 RED 기록(T-P5-002, 2026-12-15): auth.controller.ts getMe가 세션 정책 대신 기본값(pwDays 90 · warnMin 5)을 쓰게 잠시 고정하면
  // 이 시험이 ‘AssertionError: expected 90 to be 45’로 실패했다(1 failed · 35 skipped, -t F-1452) — 되돌린 뒤 통과. 기본값 고정 회귀를 잡는다.
  // F-1498(SSO 비상 로그인 모드 권한 · 감사)의 RED 기록은 e2e/rbac/p4-bypass.spec.ts(QA 쓰기 범위) 몫이다.
  it('[F-1452][F-1502] /auth/me — 기본값과 다른 정책(pwDays 45 · warnMin 7)을 저장하면 응답이 그 값(F-1452 — 기본값 고정이면 RED: expected 90 to be 45)', async () => {
    await setPolicy({ mode: 'local', pwDays: 45, warnMin: 7 });
    try {
      const sid = (await api.login('adm1', PW)).cookie!;
      const me = await api.me(sid);
      expect(me.status).toBe(200);
      const body = me.body as { pwDays: number; pwChangeRequired: boolean; session: { idleMin: number; warnMin: number } };
      expect(body.pwDays).toBe(45);
      expect(body.pwChangeRequired).toBe(false);
      expect(body.session.warnMin).toBe(7);
      expect(body.session.idleMin).toBe(30);
    } finally {
      await setPolicy({ mode: 'local', pwDays: AUTH_POLICY_DEFAULTS.pwDays, warnMin: AUTH_POLICY_DEFAULTS.warnMin });
    }
  });
});

describe('통합: 인증 방식 읽기 · 저장(users)', () => {
  // 앱 계정은 인증 방식 행을 지울 수 없다(GRANT — 저장 · 갱신만) — 시험 준비는 소유 계정으로
  beforeAll(() => pg.owner.db.delete(schema.authPolicy));
  const certRef = () => `file:${posix(join(secrets, 'idp.pem'))}`;
  const body = (mode: string, extra: Record<string, unknown> = {}) => ({ mode, sso: { protocol: 'saml', entryUrl: 'https://idp.kda.test/sso', issuer: SAML_ISS, spEntityId: SP, certRef: certRef(), ...extra } });

  it('권한 — Admin 아님 403 · Admin은 행 없으면 local · rev 0 · ETag', async () => {
    const u = (await api.login('loc1', PW)).cookie!;
    expect((await api.call('GET', '/api/v1/auth/policy', { cookie: u })).status).toBe(403);
    expect((await api.call('PUT', '/api/v1/auth/policy', { cookie: u, body: { mode: 'local' }, headers: { 'if-match': '0', 'x-neodb-actor': 'loc1' } })).status).toBe(403);
    const a = (await api.login('adm1', PW)).cookie!;
    const r = await api.call('GET', '/api/v1/auth/policy', { cookie: a });
    expect(r.status).toBe(200);
    expect(r.headers.etag).toBe('0');
    expect(r.body).toMatchObject({ mode: 'local', sso: null, rev: 0, pwMin: 9, pwDays: 90, lockFails: 5, lockMin: 10, idleMin: 30, warnMin: 5 });
  });

  it('저장 — SSO만(SAML) · 감사 ‘인증 방식 변경’ · 낡은 If-Match 409 · 설정 모자람 409 · 비상 Admin 없음 409', async () => {
    const a = (await api.login('adm1', PW)).cookie!;
    const put = (b: unknown, rev: string) => api.call('PUT', '/api/v1/auth/policy', { cookie: a, body: b, headers: { 'if-match': rev, 'x-neodb-actor': 'adm1' } });
    const incomplete = await put({ mode: 'both', sso: { protocol: 'saml', entryUrl: 'https://idp.kda.test/sso' } }, '0');
    expect(incomplete.status).toBe(409);
    expect(incomplete.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'sso_config_incomplete' } });
    const ok = await put(body('sso'), '0');
    expect(ok.status).toBe(200);
    expect(ok.headers.etag).toBe('1');
    expect(ok.body).toMatchObject({ mode: 'sso', rev: 1, updatedBy: 'adm1', sso: { protocol: 'saml', issuer: SAML_ISS, certRef: certRef() } });
    expect(await lastAudit('인증 방식 변경')).toMatchObject({ actorId: 'adm1', target: '인증', why: 'ID · 비밀번호 → SSO만 (관리자 비상 로그인 허용) · SAML 2.0' });
    expect((await put(body('both'), '0')).body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
    // 같은 값이면 쓰기 · 감사 없이 그대로
    expect((await put(body('sso'), '1')).body).toMatchObject({ rev: 1 });
    expect((await put({ mode: 'local' }, '1')).body).toMatchObject({ mode: 'local', sso: null, rev: 2 });
  });

  it('비상 로그인 Admin 재검사 — 다른 Admin이 모두 SSO 계정이면 409 no_break_glass_admin', async () => {
    await addUser(pg.db, { id: 'admsolo', roles: ['admin'] });
    const a = (await api.login('admsolo', PW)).cookie!;
    // admsolo 말고 local Admin을 모두 SSO 계정으로, admsolo 자신은 임시 비밀번호로 — 실제로 비상 로그인할 수 있는 Admin이 없다
    for (const id of ['adm1', 'adm2', 'admtmp']) await pg.db.update(schema.users).set({ auth: 'sso' }).where(eq(schema.users.id, id));
    await pg.db.update(schema.users).set({ pwTemp: true, pwTempUntil: new Date(Date.now() + 3600_000) }).where(eq(schema.users.id, 'admsolo'));
    try {
      const cur = await api.call('GET', '/api/v1/auth/policy', { cookie: a });
      const r = await api.call('PUT', '/api/v1/auth/policy', { cookie: a, body: body('sso'), headers: { 'if-match': String(cur.body.rev), 'x-neodb-actor': 'admsolo' } });
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', message: AUTH_POLICY_CONFLICT_TEXT.no_break_glass_admin, detail: { reason: 'no_break_glass_admin' } });
    } finally {
      for (const id of ['adm1', 'adm2', 'admtmp']) await pg.db.update(schema.users).set({ auth: 'local' }).where(eq(schema.users.id, id));
      await pg.db.update(schema.users).set({ pwTemp: false, pwTempUntil: null }).where(eq(schema.users.id, 'admsolo'));
    }
  });

  it('TP4302-01 SSO만 전환 재검사 — 실패 잠금 시간이 지난 local Admin은 비상 로그인 자격으로 센다(시간 안이면 409)', async () => {
    await addUser(pg.db, { id: 'admexp', roles: ['admin'] });
    const a = (await api.login('adm1', PW)).cookie!;
    // admexp 말고 local Admin을 모두 SSO 계정으로 — 남은 비상 로그인 후보는 admexp 하나
    const admins = (await pg.db.select({ id: schema.userRoles.userId }).from(schema.userRoles).where(eq(schema.userRoles.role, 'admin'))).map((r) => r.id);
    const others = (await pg.db.select({ id: schema.users.id }).from(schema.users).where(and(inArray(schema.users.id, admins), ne(schema.users.id, 'admexp'), eq(schema.users.auth, 'local')))).map((r) => r.id);
    await pg.db.update(schema.users).set({ auth: 'sso' }).where(inArray(schema.users.id, others));
    const lock = (ms: number) => pg.db.update(schema.users).set({ status: 'locked', fails: 5, lockUntil: new Date(Date.now() + ms) }).where(eq(schema.users.id, 'admexp'));
    const put = async () => {
      const cur = await api.call('GET', '/api/v1/auth/policy', { cookie: a });
      return api.call('PUT', '/api/v1/auth/policy', { cookie: a, body: body('sso'), headers: { 'if-match': String(cur.body.rev), 'x-neodb-actor': 'adm1' } });
    };
    try {
      await lock(600_000);
      expect((await put()).body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'no_break_glass_admin' } });
      await lock(-60_000);
      const ok = await put();
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ mode: 'sso' });
    } finally {
      await pg.db.update(schema.users).set({ auth: 'local' }).where(inArray(schema.users.id, others));
      await pg.db.update(schema.users).set({ status: 'active', fails: 0, lockUntil: null, auth: 'sso' }).where(eq(schema.users.id, 'admexp'));
    }
  });
});
