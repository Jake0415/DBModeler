import * as client from 'openid-client';
import { oidcUserInfoSubOk, type SsoFailReason, type SsoProviderConfig } from '@neodb/domain';
import { ssoIssuerMatches } from '@neodb/rules';

/**
 * OIDC(T-P4-302) — openid-client(301이 잠금 파일에 넣음)로 인가 코드 + PKCE(S256) 흐름.
 * 계약(auth-sso 조각 authSsoOidcCallback): ③ 코드 교환(PKCE 검증값 · 클라이언트 비밀값 = 참조에서 읽음) ④ id_token 검증 — 서명(JWKS) · iss = 설정 issuer ·
 * aud = client_id(azp) · exp · iat · nonce ⑤ 불변 식별자 = sub. UserInfo를 쓰면 sub가 검증된 ID 토큰 sub와 같아야 한다(domain oidcUserInfoSubOk).
 * 바깥 요청(발견 문서 · 토큰 · JWKS · UserInfo)은 넘겨받은 fetch로 한다 — 운영은 전역 fetch, 시험은 가짜 IdP 응답을 주는 함수.
 */
export type OidcFetch = (url: string, init: RequestInit) => Promise<Response>;
export interface OidcSetup {
  provider: SsoProviderConfig;
  clientSecret: string;
  /** redirect_uri(domain oidcCallbackUrl) */
  callbackUrl: string;
  fetch?: OidcFetch;
}
/** 연결 클레임을 비웠을 때(domain SsoProviderConfig idClaim) */
export const OIDC_DEFAULT_ID_CLAIM = 'preferred_username';
const TIMEOUT_SEC = 10;

async function configOf(s: OidcSetup): Promise<client.Configuration> {
  const opts: client.DiscoveryRequestOptions = { timeout: TIMEOUT_SEC, ...(s.fetch ? { [client.customFetch]: s.fetch as never } : {}) };
  const cfg = await client.discovery(new URL(s.provider.entryUrl), s.provider.clientId!, s.clientSecret, undefined, opts);
  if (s.fetch) cfg[client.customFetch] = s.fetch as never;
  cfg.timeout = TIMEOUT_SEC;
  // id_token 서명(JWKS) 검증을 켠다 — 라이브러리 기본은 토큰 엔드포인트(TLS)에서 받은 id_token의 서명을 보지 않는다(계약 ④ ‘서명(JWKS)’ — 시험이 위조 서명으로 확인)
  client.enableNonRepudiationChecks(cfg);
  return cfg;
}

/** 인가 요청 주소 — state · nonce 원문, PKCE 검증값(흐름 행에 둔다)의 S256 */
export async function oidcAuthorizeUrl(s: OidcSetup, p: { state: string; nonce: string; codeVerifier: string }): Promise<string> {
  const cfg = await configOf(s);
  const scope = (s.provider.idClaim ?? OIDC_DEFAULT_ID_CLAIM) === OIDC_DEFAULT_ID_CLAIM ? 'openid profile' : 'openid';
  return client.buildAuthorizationUrl(cfg, {
    redirect_uri: s.callbackUrl, scope, state: p.state, nonce: p.nonce,
    code_challenge: await client.calculatePKCECodeChallenge(p.codeVerifier), code_challenge_method: 'S256',
  }).href;
}

export type OidcResult =
  | { ok: true; subject: string; issuer: string; claims: Record<string, unknown> }
  | { ok: false; reason: Extract<SsoFailReason, 'signature' | 'issuer' | 'audience' | 'assertion_expired' | 'nonce' | 'state' | 'no_subject' | 'subject_mismatch' | 'idp_error'>; detail: string };

/** openid-client(oauth4webapi) 오류 → 실패 원인. code · cause.claim을 원인 사슬 끝까지 본다 */
export function oidcFailReason(e: unknown): Exclude<OidcResult, { ok: true }>['reason'] {
  for (let c: unknown = e, i = 0; c && typeof c === 'object' && i < 5; c = (c as { cause?: unknown }).cause, i++) {
    const o = c as { code?: unknown; claim?: unknown; message?: unknown };
    const claim = typeof o.claim === 'string' ? o.claim : undefined;
    const msg = typeof o.message === 'string' ? o.message : '';
    if (o.code === 'OAUTH_JWT_TIMESTAMP_CHECK_FAILED' || claim === 'exp' || claim === 'iat' || claim === 'nbf') return 'assertion_expired';
    if (claim === 'nonce' || /nonce/i.test(msg)) return 'nonce';
    if (claim === 'iss' || /"iss"|issuer/i.test(msg)) return 'issuer';
    if (claim === 'aud' || claim === 'azp' || /"aud"|"azp"|audience/i.test(msg)) return 'audience';
    if (claim === 'sub' || /"sub"/.test(msg)) return 'subject_mismatch';
    if (claim === 'state' || /"state"/.test(msg)) return 'state';
    if (o.code === 'OAUTH_JWS_SIGNATURE_VERIFICATION_FAILED' || o.code === 'OAUTH_JWKS_NO_MATCHING_KEY' || /signature/i.test(msg)) return 'signature';
  }
  return 'idp_error';
}

/**
 * 돌아오기 검증 — query = 돌아온 쿼리(code · state · iss), state · nonce = 흐름 원문, codeVerifier = 흐름 행 PKCE 검증값.
 * 성공이면 sub(불변 식별자) · 검증된 클레임(연결 클레임이 id_token에 없으면 UserInfo 값을 더함 — sub가 같을 때만).
 */
export async function oidcCallback(s: OidcSetup, query: { code: string; state: string; iss?: string }, p: { state: string; nonce: string; codeVerifier: string }): Promise<OidcResult> {
  const idClaim = s.provider.idClaim ?? OIDC_DEFAULT_ID_CLAIM;
  try {
    const cfg = await configOf(s);
    const current = new URL(s.callbackUrl);
    current.searchParams.set('code', query.code);
    current.searchParams.set('state', query.state);
    if (query.iss !== undefined) current.searchParams.set('iss', query.iss);
    const tokens = await client.authorizationCodeGrant(cfg, current, { pkceCodeVerifier: p.codeVerifier, expectedState: p.state, expectedNonce: p.nonce, idTokenExpected: true });
    const claims = tokens.claims() as Record<string, unknown> | undefined;
    if (!claims) return { ok: false, reason: 'idp_error', detail: 'no id_token' };
    // 설정의 발급자와 글자 그대로(rules ssoIssuerMatches — TP4301-R10). openid-client는 발견 문서의 issuer와 비교한다 — 둘 다 맞아야 한다
    if (!ssoIssuerMatches(s.provider.issuer ?? '', claims.iss)) return { ok: false, reason: 'issuer', detail: 'iss != configured issuer' };
    const sub = typeof claims.sub === 'string' ? claims.sub : '';
    if (!sub) return { ok: false, reason: 'no_subject', detail: 'no sub' };
    const out: Record<string, unknown> = { ...claims };
    if (out[idClaim] === undefined && tokens.access_token) {
      const ui = await client.fetchUserInfo(cfg, tokens.access_token, client.skipSubjectCheck);
      // UserInfo sub = 검증된 ID 토큰 sub(OpenID Connect Core §5.3.2 · D-136 ②) — 라이브러리 검사를 끄고 계약 함수 한 곳으로 본다
      if (!oidcUserInfoSubOk(sub, ui.sub)) return { ok: false, reason: 'subject_mismatch', detail: 'userinfo sub != id_token sub' };
      if (ui[idClaim] !== undefined) out[idClaim] = ui[idClaim];
    }
    return { ok: true, subject: sub, issuer: String(claims.iss), claims: out };
  } catch (e) {
    return { ok: false, reason: oidcFailReason(e), detail: e instanceof Error ? `${(e as { code?: string }).code ?? ''} ${e.message}`.slice(0, 200) : 'error' };
  }
}
