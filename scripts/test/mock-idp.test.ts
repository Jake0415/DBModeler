// T-P4-306 모의 IdP · 메일 도우미 시험 — 모의 IdP를 같은 프로세스에서 띄우고(TLS 포함), 실제 검증 라이브러리(apps/api가 쓰는 @node-saml/node-saml · jose)로
// 정상 응답은 통과 · 거절 사례는 실패하는지 본다. 302(SSO 서버)가 같은 라이브러리로 검증하므로 여기서 통과하면 그쪽 E2E에서도 같은 결과가 나온다.
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SAML } from '@node-saml/node-saml';
import { createLocalJWKSet, decodeJwt, jwtVerify, type JSONWebKeySet } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error — 의존성 없는 .mjs(타입 선언 없음)
import { createMockIdp, MOCK_IDP_USERS as SERVER_USERS, OIDC_FAULTS, SAML_FAULTS } from '../../infra/dev/mock-idp/server.mjs';
import { MOCK_IDP_FAULTS, MOCK_IDP_USERS, mockIdpNext, mockIdpReset } from '../../e2e/fixtures/mock-idp';
import { clearMail, findMail, readMail, waitForMail } from '../../e2e/fixtures/mailpit';

interface Idp { url: string; port: number; clientId: string; issuer: { oidc: string; saml: string }; files: Record<string, string>; close: () => Promise<void> }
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
  idp = await createMockIdp({ port: 0, host: '127.0.0.1', dataDir: dir, log: () => {} });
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
    if (!code) return { back, nonce };
    const basic = Buffer.from(`${encodeURIComponent(idp.clientId)}:${encodeURIComponent(secret)}`).toString('base64');
    const tok = await call(`${idp.url}/oidc/token`, { ...form({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, code_verifier: o.tokenVerifier ?? verifier }), headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${basic}` } });
    return { back, nonce, code, basic, tok, body: JSON.parse(tok.body) };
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
  });
  it('코드는 한 번만 · PKCE 틀리면 · 비밀값 틀리면 거절', async () => {
    const r = await flow();
    const again = await call(`${idp.url}/oidc/token`, { ...form({ grant_type: 'authorization_code', code: r.code!, redirect_uri: REDIRECT, code_verifier: 'x' }), headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${r.basic}` } });
    expect(JSON.parse(again.body).error).toBe('invalid_grant');
    const bad = await flow({ tokenVerifier: 'wrong-verifier-wrong-verifier-wrong-verifier' });
    expect(bad.tok!.status).toBe(400);
    expect(bad.body.error).toBe('invalid_grant');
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
  it('sub_mismatch — UserInfo sub가 ID 토큰 sub와 다르다', async () => {
    const r = await flow({ fault: 'sub_mismatch' });
    const idSub = decodeJwt(r.body.id_token).sub;
    const ui = JSON.parse((await call(`${idp.url}/oidc/userinfo`, { headers: { authorization: `Bearer ${r.body.access_token}` } })).body);
    expect(ui.sub).not.toBe(idSub);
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

  it('정상(로그인 화면) — 응답 · 단언 서명, 발급자, Audience, InResponseTo 검증 통과 · NameID = 로그인 ID', async () => {
    const s = sp();
    const r = await samlFlow(s, { viaForm: true, user: 'tsso2' });
    expect(r.RelayState).toBe('/home');
    const { profile } = await s.validatePostResponseAsync({ SAMLResponse: r.SAMLResponse });
    expect(profile?.nameID).toBe('tsso2');
    expect(profile?.issuer).toBe(idp.issuer.saml);
    expect(profile?.['sub']).toBe('mock-sub-0002');
    expect(profile?.['employee_no']).toBe('E1002');
  });
  it.each(['bad_signature', 'unsigned', 'expired', 'wrong_audience', 'wrong_issuer', 'in_response_to_mismatch', 'idp_error'])('거절 사례 %s — 검증 실패', async (fault) => {
    const s = sp();
    const r = await samlFlow(s, { fault });
    await expect(s.validatePostResponseAsync({ SAMLResponse: r.SAMLResponse })).rejects.toThrow(SAML_WHY[fault]);
  });
  it('replay — 직전 정상 응답을 그대로 다시 보내면 두 번째는 거절', async () => {
    const s = sp();
    const ok = await samlFlow(s);
    await s.validatePostResponseAsync({ SAMLResponse: ok.SAMLResponse });
    const again = await samlFlow(s, { fault: 'replay' });
    expect(again.SAMLResponse).toBe(ok.SAMLResponse);
    await expect(s.validatePostResponseAsync({ SAMLResponse: again.SAMLResponse })).rejects.toThrow();
  });
  it('/_mock/reset 뒤에는 대기 사례가 없다', async () => {
    await mockIdpNext({ user: 'tsso1', fault: 'expired', proto: 'saml', key: 'urn:x' }, { baseUrl: idp.url, ca });
    await mockIdpReset({ baseUrl: idp.url, ca });
    expect(JSON.parse((await call(`${idp.url}/_mock/state`)).body).next).toEqual([]);
  });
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
