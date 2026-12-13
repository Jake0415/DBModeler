import { describe, expect, it } from 'vitest';
import * as client from 'openid-client';
import type { SsoProviderConfig } from '@neodb/domain';
import { oidcAuthorizeUrl, oidcCallback, oidcFailReason } from '../../src/auth/sso-oidc.js';
import { fakeOidc, testKey } from './sso-fixtures.js';

// T-P4-302 — OIDC 인가 코드 + PKCE(모의 IdP 없이 가짜 fetch로 발견 문서 · JWKS · 토큰 · UserInfo 응답). 추적: BH-login-022 · 023
const ISS = 'https://idp.kda.test/realms/kda', CLIENT = 'neodb', CB = 'https://neodb.kda.test/api/v1/auth/sso/oidc/callback';
const key = testKey('k1'), other = testKey('k1');
const provider: SsoProviderConfig = { protocol: 'oidc', entryUrl: ISS, issuer: ISS, clientId: CLIENT, spEntityId: null, certRef: null, clientSecretRef: 'env:NEODB_SSO_X', idClaim: null };
const flow = { state: 'st-1', nonce: 'nonce-1', codeVerifier: client.randomPKCECodeVerifier() };

const setup = (o: { idClaims?: (c: Record<string, unknown>) => Record<string, unknown>; userinfo?: Record<string, unknown>; signWith?: typeof key; provider?: Partial<SsoProviderConfig> } = {}) => {
  const f = fakeOidc(ISS, CLIENT, key);
  f.nonce = flow.nonce;
  if (o.idClaims) f.idClaims = o.idClaims;
  if (o.userinfo) f.userinfo = o.userinfo;
  if (o.signWith) f.signWith = o.signWith;
  return { f, s: { provider: { ...provider, ...o.provider }, clientSecret: 'secret-x', callbackUrl: CB, fetch: f.fetch } };
};
const call = (o: Parameters<typeof setup>[0] = {}, p = flow) => {
  const { f, s } = setup(o);
  return oidcCallback(s, { code: 'code-1', state: p.state }, p).then((r) => ({ r, f }));
};

describe('[T-P4-302] OIDC 돌아오기 검증', () => {
  it('[BH-login-022] 인가 요청 — state · nonce · PKCE(S256) · redirect_uri · client_id', async () => {
    const { s } = setup();
    const url = new URL(await oidcAuthorizeUrl(s, flow));
    expect(url.origin + url.pathname).toBe(`${ISS}/authorize`);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      response_type: 'code', client_id: CLIENT, redirect_uri: CB, state: 'st-1', nonce: 'nonce-1', code_challenge_method: 'S256',
      code_challenge: await client.calculatePKCECodeChallenge(flow.codeVerifier), scope: 'openid profile',
    });
  });

  it('[BH-login-022] 맞는 id_token — sub(불변 식별자) · 연결 클레임, 코드 교환에 PKCE 검증값을 보낸다', async () => {
    const { r, f } = await call();
    expect(r).toMatchObject({ ok: true, subject: 'sub-1', issuer: ISS });
    if (r.ok) expect(r.claims.preferred_username).toBe('sso1');
    expect(f.lastToken?.get('code_verifier')).toBe(flow.codeVerifier);
    expect(f.lastToken?.get('redirect_uri')).toBe(CB);
  });

  it('[BH-login-023] 서명 위조(JWKS에 없는 키) → signature', async () => {
    expect((await call({ signWith: other })).r).toMatchObject({ ok: false, reason: 'signature' });
  });

  it('[BH-login-023] nonce 불일치(재사용 · 다른 흐름의 토큰) → nonce', async () => {
    expect((await call({ idClaims: (c) => ({ ...c, nonce: 'nonce-other' }) })).r).toMatchObject({ ok: false, reason: 'nonce' });
  });

  it('[BH-login-023] 만료된 id_token → assertion_expired', async () => {
    const past = Math.floor(Date.now() / 1000) - 3600;
    expect((await call({ idClaims: (c) => ({ ...c, iat: past - 300, exp: past }) })).r).toMatchObject({ ok: false, reason: 'assertion_expired' });
  });

  it('[BH-login-023] aud 불일치 → audience · iss 불일치 → issuer', async () => {
    expect((await call({ idClaims: (c) => ({ ...c, aud: 'someone-else' }) })).r).toMatchObject({ ok: false, reason: 'audience' });
    expect((await call({ idClaims: (c) => ({ ...c, iss: 'https://evil.test' }) })).r).toMatchObject({ ok: false, reason: 'issuer' });
  });

  it('[BH-login-023] 설정 발급자와 글자가 다르면(발견 문서 issuer와는 같아도) → issuer', async () => {
    expect((await call({ provider: { issuer: `${ISS}/` } })).r).toMatchObject({ ok: false, reason: 'issuer' });
  });

  it('[BH-login-023] 연결 클레임이 id_token에 없으면 UserInfo — sub가 id_token sub와 다르면 subject_mismatch, 같으면 그 값', async () => {
    const strip = (c: Record<string, unknown>) => { const { preferred_username: _p, ...rest } = c; return rest; };
    expect((await call({ idClaims: strip, userinfo: { sub: 'sub-OTHER', preferred_username: 'admin' } })).r).toMatchObject({ ok: false, reason: 'subject_mismatch' });
    const ok = (await call({ idClaims: strip, userinfo: { sub: 'sub-1', preferred_username: 'sso2' } })).r;
    expect(ok).toMatchObject({ ok: true, subject: 'sub-1' });
    if (ok.ok) expect(ok.claims.preferred_username).toBe('sso2');
  });

  it('[BH-login-023] sub 없음 → no_subject(라이브러리가 먼저 거절하면 그 원인)', async () => {
    const r = (await call({ idClaims: (c) => { const { sub: _s, ...rest } = c; return rest; } })).r;
    expect(r.ok).toBe(false);
  });

  it('오류 → 원인(원인 사슬 · 알 수 없으면 idp_error)', () => {
    expect(oidcFailReason({ code: 'OAUTH_JWT_TIMESTAMP_CHECK_FAILED' })).toBe('assertion_expired');
    expect(oidcFailReason({ message: 'x', cause: { claim: 'nonce' } })).toBe('nonce');
    expect(oidcFailReason({ cause: { claim: 'azp' } })).toBe('audience');
    expect(oidcFailReason({ cause: { claim: 'sub' } })).toBe('subject_mismatch');
    expect(oidcFailReason({ cause: { claim: 'state' } })).toBe('state');
    expect(oidcFailReason({ code: 'OAUTH_JWKS_NO_MATCHING_KEY' })).toBe('signature');
    expect(oidcFailReason(new Error('network down'))).toBe('idp_error');
    expect(oidcFailReason(null)).toBe('idp_error');
  });
});
