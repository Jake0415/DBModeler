// T-P4-306 모의 IdP · 메일 도우미 시험 — 모의 IdP를 같은 프로세스에서 띄우고(TLS 포함), 실제 검증 라이브러리(apps/api가 쓰는 @node-saml/node-saml · jose)로
// 정상 응답은 통과 · 거절 사례는 실패하는지 본다. 302(SSO 서버)가 같은 라이브러리로 검증하므로 여기서 통과하면 그쪽 E2E에서도 같은 결과가 나온다.
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createServer as createTcpServer, type Server as TcpServer, type Socket } from 'node:net';
import { createServer as createHttpsServer, request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SAML } from '@node-saml/node-saml';
import { createLocalJWKSet, decodeJwt, jwtVerify, type JSONWebKeySet } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { oidcUserInfoSubOk, type SsoFailReason } from '@neodb/domain';
import { ssoLinkDecision } from '@neodb/rules';
// @ts-expect-error — 의존성 없는 .mjs(타입 선언 없음)
import { createMockIdp, MOCK_IDP_USERS as SERVER_USERS, OIDC_FAULTS, SAML_FAULTS } from '../../infra/dev/mock-idp/server.mjs';
import { MOCK_IDP_FAULTS, MOCK_IDP_USERS, mockIdpNext, mockIdpReset } from '../../e2e/fixtures/mock-idp';
import { clearMail, findMail, readMail, waitForMail } from '../../e2e/fixtures/mailpit';

interface Idp { server: { address(): { address: string; port: number } }; url: string; port: number; clientId: string; issuer: { oidc: string; saml: string }; files: Record<string, string>; close: () => Promise<void> }
let idp: Idp;
let dir: string;
let ca: string;
let secret: string;
const REDIRECT = 'http://localhost:4999/api/v1/auth/sso/oidc/callback';
const SP = 'urn:neodb:test:sp';
const ACS = 'http://localhost:4999/api/v1/auth/sso/saml/acs';

interface Res { status: number; headers: Record<string, string | string[] | undefined>; body: string }
function call(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Res> {
  return new Promise((ok, fail) => {
    const r = request(url, { method: init.method ?? 'GET', headers: init.headers, ca }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (body += c));
      res.on('end', () => ok({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    r.on('error', fail);
    r.end(init.body);
  });
}
const form = (o: Record<string, string>) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });
const hidden = (html: string, name: string) => new RegExp(`name="${name}" value="([^"]*)"`).exec(html)?.[1]?.replace(/&quot;/g, '"').replace(/&amp;/g, '&') ?? null;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mock-idp-'));
  // host를 주지 않는다 — 기본 바인딩이 루프백(127.0.0.1)인지 본다(TP4306-05)
  idp = await createMockIdp({ port: 0, dataDir: dir, log: () => {} });
  ca = readFileSync(idp.files.ca, 'utf8');
  secret = readFileSync(idp.files.clientSecret, 'utf8').trim();
}, 60_000);
afterAll(async () => {
  await idp?.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('모의 IdP 기동 · TLS', () => {
  it('시험 전용 CA로 TLS 검증이 되고(호스트 localhost) 첫 화면에 시험 전용 표시가 있다', async () => {
    const r = await call(`${idp.url}/`);
    expect(r.status).toBe(200);
    expect(r.body).toContain('시험 전용 모의 IdP');
    expect(idp.url).toBe(`https://localhost:${idp.port}`);
  });
  it('host를 주지 않으면 루프백(127.0.0.1)에만 바인딩한다 — 모의 인증 · 시험 제어가 바깥에 열리지 않는다(TP4306-05)', () => {
    expect(idp.server.address().address).toBe('127.0.0.1');
  });
  it('고정 시험 사용자 목록이 고정물(e2e/fixtures/mock-idp.ts)과 같다', async () => {
    expect(JSON.parse((await call(`${idp.url}/_mock/users`)).body)).toEqual(SERVER_USERS);
    expect(MOCK_IDP_USERS).toEqual(SERVER_USERS);
    expect(MOCK_IDP_FAULTS).toEqual({ saml: SAML_FAULTS, oidc: OIDC_FAULTS });
    // 이메일 클레임 · 속성 없음, 불변 식별자는 모두 다르다
    expect(new Set(SERVER_USERS.map((u: { sub: string }) => u.sub)).size).toBe(SERVER_USERS.length);
    expect(JSON.stringify(SERVER_USERS)).not.toMatch(/email|@/i);
  });
});

describe('OIDC', () => {
  let jwks: JSONWebKeySet;
  beforeAll(async () => {
    jwks = JSON.parse((await call(`${idp.url}/oidc/jwks`)).body);
  });
  it('discovery — 발급자 · 엔드포인트 · PKCE S256 · RS256', async () => {
    const d = JSON.parse((await call(`${idp.url}/.well-known/openid-configuration`)).body);
    expect(d.issuer).toBe(idp.url);
    expect(d.jwks_uri).toBe(`${idp.url}/oidc/jwks`);
    expect(d.code_challenge_methods_supported).toEqual(['S256']);
    expect(d.id_token_signing_alg_values_supported).toEqual(['RS256']);
    expect(jwks.keys).toHaveLength(1);
    expect(jwks.keys[0]).toMatchObject({ kty: 'RSA', alg: 'RS256', use: 'sig' });
    expect(JSON.stringify(jwks)).not.toMatch(/"d"|"p"|"q"/);
  });

  /** 인가 → (로그인 화면 또는 /_mock/next) → 코드 → 토큰 */
  async function flow(o: { user?: string; fault?: string; viaForm?: boolean; nonce?: string; verifier?: string; tokenVerifier?: string } = {}) {
    const verifier = o.verifier ?? randomBytes(32).toString('base64url');
    const nonce = o.nonce ?? randomBytes(16).toString('base64url');
    const state = randomBytes(8).toString('hex');
    const qs = new URLSearchParams({ client_id: idp.clientId, response_type: 'code', redirect_uri: REDIRECT, scope: 'openid profile', state, nonce, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
    let loc: string;
    if (o.viaForm) {
      const page = await call(`${idp.url}/oidc/authorize?${qs}`);
      expect(page.status).toBe(200);
      expect(page.body).toContain('<label for="user">시험 사용자</label>');
      const r = await call(`${idp.url}/login`, form({ flow: hidden(page.body, 'flow')!, user: o.user ?? 'tsso1', fault: o.fault ?? 'none' }));
      expect(r.status).toBe(302);
      loc = String(r.headers.location);
    } else {
      await mockIdpNext({ user: o.user ?? 'tsso1', fault: (o.fault ?? 'none') as never, proto: 'oidc', key: idp.clientId }, { baseUrl: idp.url, ca });
      const r = await call(`${idp.url}/oidc/authorize?${qs}`);
      expect(r.status).toBe(302);
      loc = String(r.headers.location);
    }
    const back = new URL(loc);
    expect(back.origin + back.pathname).toBe(REDIRECT);
    expect(back.searchParams.get('state')).toBe(state);
    expect(back.searchParams.get('iss')).toBe(idp.url);
    const code = back.searchParams.get('code');
    if (!code) return { back, nonce, verifier };
    const basic = Buffer.from(`${encodeURIComponent(idp.clientId)}:${encodeURIComponent(secret)}`).toString('base64');
    const tok = await call(`${idp.url}/oidc/token`, { ...form({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, code_verifier: o.tokenVerifier ?? verifier }), headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${basic}` } });
    return { back, nonce, verifier, code, basic, tok, body: JSON.parse(tok.body) };
  }
  /**
   * 302 OIDC 돌아오기 순서 흉내(계약 authSsoOidcCallback ④ ~ ⑤ + 연결 클레임) — 연결 클레임은 ID 토큰에서 먼저 읽고,
   * 없을 때만 UserInfo를 불러 oidcUserInfoSubOk(domain)로 sub를 맞춘다. 원인 문구(SsoFailReason)까지 돌려준다.
   */
  async function oidcCallback(body: { id_token: string; access_token: string }, nonce: string, idClaim = 'preferred_username'): Promise<{ fail: SsoFailReason } | { sub: string; claim: unknown; userinfo: boolean }> {
    const { payload } = await verify(body.id_token);
    if (payload.nonce !== nonce) return { fail: 'nonce' };
    const sub = payload.sub!;
    if (payload[idClaim] !== undefined) return { sub, claim: payload[idClaim], userinfo: false };
    const ui = JSON.parse((await call(`${idp.url}/oidc/userinfo`, { headers: { authorization: `Bearer ${body.access_token}` } })).body);
    if (!oidcUserInfoSubOk(sub, ui.sub)) return { fail: 'subject_mismatch' };
    return { sub, claim: ui[idClaim], userinfo: true };
  }
  const OIDC_WHY: Record<string, RegExp> = { bad_signature: /signature verification failed/, expired: /"exp" claim timestamp check failed/, wrong_audience: /"aud" claim/, wrong_issuer: /"iss" claim/ };
  const verify = (t: string) => jwtVerify(t, createLocalJWKSet(jwks), { issuer: idp.url, audience: idp.clientId, algorithms: ['RS256'] });

  it('정상(로그인 화면) — ID 토큰 서명 · 발급자 · aud · nonce 검증 통과, UserInfo sub = ID 토큰 sub', async () => {
    const r = await flow({ viaForm: true, user: 'tsso1' });
    expect(r.tok!.status).toBe(200);
    const { payload } = await verify(r.body.id_token);
    expect(payload).toMatchObject({ sub: 'mock-sub-0001', preferred_username: 'tsso1', nonce: r.nonce });
    expect(payload.email).toBeUndefined();
    const ui = await call(`${idp.url}/oidc/userinfo`, { headers: { authorization: `Bearer ${r.body.access_token}` } });
    expect(JSON.parse(ui.body).sub).toBe(payload.sub);
    expect(await oidcCallback(r.body, r.nonce)).toEqual({ sub: 'mock-sub-0001', claim: 'tsso1', userinfo: false });
  });
  it('코드는 한 번만 · PKCE 틀리면 · 비밀값 틀리면 거절', async () => {
    const r = await flow();
    // 첫 교환이 성공한 뒤 같은 코드 · 같은 올바른 검증값으로 다시 — PKCE가 아니라 코드 소비 때문에 거절돼야 한다(TP4306-07)
    expect(r.tok!.status).toBe(200);
    const again = await call(`${idp.url}/oidc/token`, { ...form({ grant_type: 'authorization_code', code: r.code!, redirect_uri: REDIRECT, code_verifier: r.verifier }), headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${r.basic}` } });
    expect(again.status).toBe(400);
    expect(JSON.parse(again.body)).toEqual({ error: 'invalid_grant', error_description: '코드 없음 · 만료 · 이미 씀' });
    const bad = await flow({ tokenVerifier: 'wrong-verifier-wrong-verifier-wrong-verifier' });
    expect(bad.tok!.status).toBe(400);
    expect(bad.body).toEqual({ error: 'invalid_grant', error_description: 'PKCE 검증 실패' });
    const wrong = Buffer.from(`${idp.clientId}:nope`).toString('base64');
    const r3 = await call(`${idp.url}/oidc/token`, { ...form({ grant_type: 'authorization_code', code: 'zzz', redirect_uri: REDIRECT, code_verifier: 'x' }), headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${wrong}` } });
    expect(JSON.parse(r3.body).error).toBe('invalid_client');
  });
  it('PKCE 없는 인가 요청은 거절', async () => {
    const qs = new URLSearchParams({ client_id: idp.clientId, response_type: 'code', redirect_uri: REDIRECT, scope: 'openid', state: 's' });
    expect((await call(`${idp.url}/oidc/authorize?${qs}`)).status).toBe(400);
  });
  it.each(['bad_signature', 'expired', 'wrong_audience', 'wrong_issuer'])('거절 사례 %s — ID 토큰 검증 실패', async (fault) => {
    const r = await flow({ fault });
    expect(r.tok!.status).toBe(200);
    await expect(verify(r.body.id_token)).rejects.toThrow(OIDC_WHY[fault]);
  });
  it('nonce_mismatch — 서명은 맞지만 nonce가 보낸 값과 다르다', async () => {
    const r = await flow({ fault: 'nonce_mismatch' });
    const { payload } = await verify(r.body.id_token);
    expect(payload.nonce).not.toBe(r.nonce);
  });
  it('nonce_reuse — 직전 흐름의 nonce가 다시 온다(재생)', async () => {
    const first = await flow();
    const r = await flow({ fault: 'nonce_reuse' });
    const { payload } = await verify(r.body.id_token);
    expect(payload.nonce).toBe(first.nonce);
    expect(payload.nonce).not.toBe(r.nonce);
  });
  it('sub_mismatch — ID 토큰에 연결 클레임이 없어 UserInfo를 읽고, UserInfo sub가 달라 subject_mismatch(TP4306-04)', async () => {
    const r = await flow({ fault: 'sub_mismatch' });
    const idTok = decodeJwt(r.body.id_token);
    expect(idTok.sub).toBe('mock-sub-0001');
    for (const c of ['preferred_username', 'name', 'employee_no']) expect(idTok[c]).toBeUndefined();
    const ui = JSON.parse((await call(`${idp.url}/oidc/userinfo`, { headers: { authorization: `Bearer ${r.body.access_token}` } })).body);
    expect(ui.sub).not.toBe(idTok.sub);
    expect(ui.preferred_username).toBe('tsso1');
    expect(await oidcCallback(r.body, r.nonce)).toEqual({ fail: 'subject_mismatch' });
    // 다른 연결 클레임(employee_no)을 써도 같은 원인
    const r2 = await flow({ fault: 'sub_mismatch' });
    expect(await oidcCallback(r2.body, r2.nonce, 'employee_no')).toEqual({ fail: 'subject_mismatch' });
  });
  it('idp_error — 코드 대신 error=access_denied로 돌려보낸다', async () => {
    const r = await flow({ fault: 'idp_error' });
    expect(r.back.searchParams.get('error')).toBe('access_denied');
    expect(r.code).toBeUndefined();
  });
});

describe('SAML', () => {
  let cert: string;
  const sp = () => new SAML({
    entryPoint: `${idp.url}/saml/sso`, issuer: SP, callbackUrl: ACS, audience: SP, idpCert: cert, idpIssuer: idp.issuer.saml,
    wantAuthnResponseSigned: true, wantAssertionsSigned: true, validateInResponseTo: 'always' as never,
  });
  const SAML_WHY: Record<string, RegExp> = { bad_signature: /signature/i, unsigned: /signature/i, expired: /No valid subject confirmation|expired/i /* 만료된 단언은 SubjectConfirmationData NotOnOrAfter에서 먼저 걸린다 */, wrong_audience: /audience/i, wrong_issuer: /issuer/i, in_response_to_mismatch: /InResponseTo/i, idp_error: /Responder|AuthnFailed/ };
  beforeAll(() => { cert = readFileSync(idp.files.samlCert, 'utf8'); });
  const PERSISTENT = 'urn:oasis:names:tc:SAML:2.0:nameid-format:persistent';
  const asrtIdOf = (b64: string) => /<saml:Assertion\b[^>]*\sID="([^"]+)"/.exec(Buffer.from(b64, 'base64').toString('utf8'))?.[1] ?? null;
  /**
   * 302 SAML 돌아오기 순서 흉내(계약 authSsoSamlAcs ② ~ ⑤) — ② 검증(@node-saml) ③ 단언 ID 재생(issuer, assertion_id) ④ NameID(persistent) = 불변 식별자
   * ⑤ rules ssoLinkDecision(연결 클레임 uid). 원인 문구(SsoFailReason)까지 돌려준다. seen · links는 시험마다 새로.
   */
  function acs(s: SAML, st: { seen: Set<string>; links: Map<string, string>; accounts: Map<string, { id: string; auth: 'local' | 'sso' }> } = { seen: new Set(), links: new Map(), accounts: new Map() }) {
    return async (SAMLResponse: string): Promise<{ fail: SsoFailReason; error?: string } | { kind: string; userId?: string; subject: string }> => {
      let profile;
      try { ({ profile } = await s.validatePostResponseAsync({ SAMLResponse })); } catch (e) {
        const m = (e as Error).message;
        const fail: SsoFailReason = /InResponseTo/i.test(m) ? 'in_response_to' : /signature/i.test(m) ? 'signature' : /audience/i.test(m) ? 'audience' : /issuer/i.test(m) ? 'issuer' : /expired|subject confirmation/i.test(m) ? 'assertion_expired' : /Responder|AuthnFailed/.test(m) ? 'idp_error' : 'state';
        return { fail, error: m };
      }
      const asrtId = asrtIdOf(SAMLResponse);
      if (!asrtId) return { fail: 'state', error: '단언 ID 없음' };
      const key = `${profile!.issuer}|${asrtId}`;
      if (st.seen.has(key)) return { fail: 'replay' };
      st.seen.add(key);
      if (profile!.nameIDFormat !== PERSISTENT || !profile!.nameID) return { fail: 'no_subject' };
      const subject = profile!.nameID;
      const claimAcc = st.accounts.get(String(profile!['uid']));
      const linkedSubject = claimAcc ? [...st.links].find(([, uid]) => uid === claimAcc.id)?.[0] ?? null : null;
      const d = ssoLinkDecision({ subject, linkedUserId: st.links.get(subject) ?? null, claimUser: claimAcc ? { ...claimAcc, linkedSubject } : null });
      if (d.kind === 'fail') return { fail: d.reason };
      if (d.kind === 'link') st.links.set(subject, d.userId);
      return { kind: d.kind, userId: d.userId, subject };
    };
  }

  it('metadata — entityID · HTTP-Redirect SSO 주소 · 서명 인증서', async () => {
    const r = await call(`${idp.url}/saml/metadata`);
    expect(r.status).toBe(200);
    expect(r.body).toContain(`entityID="${idp.issuer.saml}"`);
    expect(r.body).toContain(`Location="${idp.url}/saml/sso"`);
    expect(r.body).toContain(cert.replace(/-----[^-]+-----|\s/g, '').slice(0, 40));
  });

  async function samlFlow(s: SAML, o: { user?: string; fault?: string; viaForm?: boolean } = {}) {
    const url = await s.getAuthorizeUrlAsync('/home', undefined, {});
    let page: Res;
    if (o.viaForm) {
      const login = await call(url);
      expect(login.body).toContain('<label for="fault">거절 사례</label>');
      page = await call(`${idp.url}/login`, form({ flow: hidden(login.body, 'flow')!, user: o.user ?? 'tsso1', fault: o.fault ?? 'none' }));
    } else {
      await mockIdpNext({ user: o.user ?? 'tsso1', fault: (o.fault ?? 'none') as never, proto: 'saml', key: SP }, { baseUrl: idp.url, ca });
      page = await call(url);
    }
    expect(page.status).toBe(200);
    expect(page.body).toContain(`action="${ACS}"`);
    return { SAMLResponse: hidden(page.body, 'SAMLResponse')!, RelayState: hidden(page.body, 'RelayState') };
  }

  it('정상(로그인 화면) — 응답 · 단언 서명, 발급자, Audience, InResponseTo 검증 통과 · NameID = 불변 식별자(persistent) · uid = 로그인 ID', async () => {
    const s = sp();
    const r = await samlFlow(s, { viaForm: true, user: 'tsso2' });
    expect(r.RelayState).toBe('/home');
    const { profile } = await s.validatePostResponseAsync({ SAMLResponse: r.SAMLResponse });
    expect(profile?.nameID).toBe('mock-sub-0002');
    expect(profile?.nameIDFormat).toBe(PERSISTENT);
    expect(profile?.['uid']).toBe('tsso2');
    expect(profile?.issuer).toBe(idp.issuer.saml);
    expect(profile?.['sub']).toBe('mock-sub-0002');
    expect(profile?.['employee_no']).toBe('E1002');
  });
  it.each(['bad_signature', 'unsigned', 'expired', 'wrong_audience', 'wrong_issuer', 'in_response_to_mismatch', 'idp_error'])('거절 사례 %s — 검증 실패', async (fault) => {
    const s = sp();
    const r = await samlFlow(s, { fault });
    await expect(s.validatePostResponseAsync({ SAMLResponse: r.SAMLResponse })).rejects.toThrow(SAML_WHY[fault]);
  });
  it('tsso1 · tsso1-reused — uid(연결 클레임)는 같고 NameID(persistent)는 달라 두 번째가 link_conflict(TP4306-02)', async () => {
    const s = sp();
    const st = { seen: new Set<string>(), links: new Map<string, string>(), accounts: new Map([['tsso1', { id: 'u-tsso1', auth: 'sso' as const }]]) };
    const a = await samlFlow(s, { user: 'tsso1' });
    const b = await samlFlow(s, { user: 'tsso1-reused' });
    const run = acs(s, st);
    expect(await run(a.SAMLResponse)).toEqual({ kind: 'link', userId: 'u-tsso1', subject: 'mock-sub-0001' });
    expect(await run(b.SAMLResponse)).toEqual({ fail: 'link_conflict' });
    const xa = Buffer.from(a.SAMLResponse, 'base64').toString('utf8');
    const xb = Buffer.from(b.SAMLResponse, 'base64').toString('utf8');
    const nid = (x: string) => /<saml:NameID Format="([^"]+)">([^<]*)</.exec(x)?.slice(1);
    const uid = (x: string) => /Name="uid"[^>]*><saml:AttributeValue>([^<]*)</.exec(x)?.[1];
    expect(nid(xa)).toEqual([PERSISTENT, 'mock-sub-0001']);
    expect(nid(xb)).toEqual([PERSISTENT, 'mock-sub-9001']);
    expect([uid(xa), uid(xb)]).toEqual(['tsso1', 'tsso1']);
  });
  it('replay — 새 흐름의 InResponseTo로 다시 서명하되 직전 단언 ID를 그대로 써서, InResponseTo 검사는 지나고 단언 ID 재생으로 거절(TP4306-03)', async () => {
    const s = sp();
    const run = acs(s, { seen: new Set(), links: new Map(), accounts: new Map([['tsso1', { id: 'u-tsso1', auth: 'sso' as const }]]) });
    const ok = await samlFlow(s);
    expect(await run(ok.SAMLResponse)).toEqual({ kind: 'link', userId: 'u-tsso1', subject: 'mock-sub-0001' });
    const again = await samlFlow(s, { fault: 'replay' });
    expect(again.SAMLResponse).not.toBe(ok.SAMLResponse);
    // 추출이 둘 다 실패하면 null === null로 통과하므로, 원본 단언 ID가 비어 있지 않음을 먼저 단언(TP4306-R03 · D-094 §6)
    expect(asrtIdOf(ok.SAMLResponse)).toMatch(/^[A-Za-z_][\w.-]+$/);
    expect(asrtIdOf(again.SAMLResponse)).toBe(asrtIdOf(ok.SAMLResponse));
    expect(await run(again.SAMLResponse)).toEqual({ fail: 'replay' });
  });
  it('거절 사례 in_response_to_mismatch는 302 순서로도 in_response_to', async () => {
    const s = sp();
    expect(await acs(s)((await samlFlow(s, { fault: 'in_response_to_mismatch' })).SAMLResponse)).toMatchObject({ fail: 'in_response_to' });
  });
  it('/_mock/reset 뒤에는 대기 사례가 없다', async () => {
    await mockIdpNext({ user: 'tsso1', fault: 'expired', proto: 'saml', key: 'urn:x' }, { baseUrl: idp.url, ca });
    await mockIdpReset({ baseUrl: idp.url, ca });
    expect(JSON.parse((await call(`${idp.url}/_mock/state`)).body).next).toEqual([]);
  });
});

describe('응답 없는 서버 — 도우미 요청에도 제한 시간(TP4306-06)', () => {
  let hang: Server;
  let tcp: TcpServer;
  let httpBase: string;
  let tlsBase: string;
  let drip: ReturnType<typeof createHttpsServer>;
  let dripBase: string;
  const socks: Socket[] = [];
  beforeAll(async () => {
    hang = createServer(() => { /* 응답하지 않는다 */ });
    tcp = createTcpServer((sock) => { socks.push(sock); /* TLS 핸드셰이크에 답하지 않는다 */ });
    await new Promise<void>((ok) => hang.listen(0, '127.0.0.1', ok));
    await new Promise<void>((ok) => tcp.listen(0, '127.0.0.1', ok));
    httpBase = `http://127.0.0.1:${(hang.address() as { port: number }).port}`;
    tlsBase = `https://127.0.0.1:${(tcp.address() as { port: number }).port}`;
    // 헤더는 바로, 본문은 100ms마다 한 글자씩 끝없이 — 소켓 유휴 제한(400ms)에는 걸리지 않는다(TP4306-R02)
    drip = createHttpsServer({ key: readFileSync(idp.files.tlsKey, 'utf8'), cert: readFileSync(idp.files.tlsCert, 'utf8') }, (_q, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.write(' '); const t = setInterval(() => res.write(' '), 100); res.on('close', () => clearInterval(t)); });
    await new Promise<void>((ok) => drip.listen(0, '127.0.0.1', ok));
    dripBase = `https://localhost:${(drip.address() as { port: number }).port}`;
  });
  afterAll(async () => {
    hang.closeAllConnections();
    drip.closeAllConnections();
    await new Promise<void>((ok) => drip.close(() => ok()));
    await new Promise<void>((ok) => hang.close(() => ok()));
    for (const x of socks) x.destroy();
    await new Promise<void>((ok) => { tcp.close(() => ok()); });
  });
  it('waitForMail — 서버가 응답을 미뤄도 제한 시간 안에 받는 사람 · 제목을 넣은 오류', async () => {
    const t0 = Date.now();
    await expect(waitForMail({ to: 'slow@neodb.test', subject: '지연' }, { baseUrl: httpBase, timeoutMs: 400, intervalMs: 100 })).rejects.toThrow(/slow@neodb\.test.*지연/);
    expect(Date.now() - t0).toBeLessThan(2500);
  });
  it('mockIdpReset — 모의 IdP가 응답하지 않으면 제한 시간 오류', async () => {
    const t0 = Date.now();
    await expect(mockIdpReset({ baseUrl: tlsBase, ca, timeoutMs: 400 })).rejects.toThrow(/제한 시간/);
    expect(Date.now() - t0).toBeLessThan(2500);
  });
  it('mockIdpReset — 본문이 조금씩 계속 들어와도 요청 시작 ~ 본문 끝 한 기한으로 끊는다(TP4306-R02)', async () => {
    const t0 = Date.now();
    await expect(mockIdpReset({ baseUrl: dripBase, ca, timeoutMs: 400 })).rejects.toThrow(/제한 시간 400ms/);
    expect(Date.now() - t0).toBeLessThan(2500);
  }, 8000);
});

describe('Mailpit 도우미(가짜 Mailpit API)', () => {
  let srv: Server;
  let base: string;
  let msgs: Array<{ ID: string; Subject: string; To: Array<{ Address: string }>; From: { Address: string }; Created: string }> = [];
  const seen: string[] = [];
  beforeAll(async () => {
    srv = createServer((req: IncomingMessage, res: ServerResponse) => {
      const u = new URL(req.url ?? '/', 'http://x');
      seen.push(`${req.method} ${u.pathname}${u.search}`);
      res.setHeader('content-type', 'application/json');
      if (req.method === 'DELETE' && u.pathname === '/api/v1/messages') { msgs = []; return res.end('ok'); }
      if (u.pathname === '/api/v1/search' || (req.method === 'GET' && u.pathname === '/api/v1/messages')) {
        const query = u.searchParams.get('query') ?? '';
        const to = /to:"([^"]+)"/.exec(query)?.[1];
        const subject = /subject:"([^"]+)"/.exec(query)?.[1];
        const list = msgs.filter((m) => (!to || m.To.some((t) => t.Address === to)) && (!subject || m.Subject.includes(subject)));
        return res.end(JSON.stringify({ total: list.length, messages_count: list.length, messages: list }));
      }
      const one = /^\/api\/v1\/message\/(.+)$/.exec(u.pathname);
      if (one) { const m = msgs.find((x) => x.ID === one[1]); return res.end(JSON.stringify({ ...m, Text: `본문 ${m?.Subject}`, HTML: '' })); }
      res.statusCode = 404;
      res.end('{}');
    });
    await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  });
  afterAll(() => new Promise<void>((ok) => srv.close(() => ok())));

  it('받는 사람 · 제목으로 찾고, 본문을 읽고, 비운다', async () => {
    msgs = [{ ID: 'a1', Subject: '[NeoDB] 확인 요청', To: [{ Address: 'tda@neodb.test' }], From: { Address: 'noreply@neodb.test' }, Created: '2026-12-13T00:00:00Z' }];
    const found = await findMail({ to: 'tda@neodb.test', subject: '확인 요청' }, { baseUrl: base });
    expect(found.map((m) => m.subject)).toEqual(['[NeoDB] 확인 요청']);
    expect(found[0]!.to).toEqual(['tda@neodb.test']);
    expect((await readMail('a1', { baseUrl: base })).text).toBe('본문 [NeoDB] 확인 요청');
    expect(await findMail({ to: 'other@neodb.test' }, { baseUrl: base })).toEqual([]);
    await clearMail({ baseUrl: base });
    expect(seen).toContain('DELETE /api/v1/messages');
    expect(await findMail({}, { baseUrl: base })).toEqual([]);
  });
  it('waitForMail — 늦게 온 메일을 기다리고, 시간이 지나면 받는 사람 · 제목을 넣은 오류', async () => {
    msgs = [];
    setTimeout(() => msgs.push({ ID: 'b1', Subject: '결재선 알림', To: [{ Address: 'town@neodb.test' }], From: { Address: 'noreply@neodb.test' }, Created: '2026-12-13T00:00:01Z' }), 300);
    const m = await waitForMail({ to: 'town@neodb.test', subject: '결재선' }, { baseUrl: base, timeoutMs: 5000, intervalMs: 100 });
    expect(m.id).toBe('b1');
    await expect(waitForMail({ to: 'none@neodb.test', subject: '없음' }, { baseUrl: base, timeoutMs: 300, intervalMs: 100 })).rejects.toThrow(/none@neodb\.test.*없음/);
  });
});
