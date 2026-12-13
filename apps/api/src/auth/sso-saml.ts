import { SAML, ValidateInResponseTo, type CacheProvider, type Profile } from '@node-saml/node-saml';
import type { SsoFailReason, SsoProviderConfig } from '@neodb/domain';

/**
 * SAML 2.0(T-P4-302) — @node-saml/node-saml(301이 잠금 파일에 넣음)로 AuthnRequest(HTTP-Redirect)를 만들고 돌아온 Response(HTTP-POST)를 검증한다.
 * 계약(auth-sso 조각 authSsoSamlAcs ②): 서명(IdP 인증서 — **단언 서명 필수**, 서명 안 된 단언 거절) · 발급자 = 설정 issuer · Audience = 우리 SP entityID ·
 * InResponseTo = 흐름 request_id · NotBefore/NotOnOrAfter(시계 차 60초) · Destination ③ 단언 ID 재생 막기(iam.sso_seen) ④ 불변 식별자 = NameID.
 * 흐름 행 · 재생 기록 저장은 부르는 쪽(SsoService)이 넘긴 함수로 한다 — 이 모듈은 DB를 모른다.
 */
export const SAML_CLOCK_SKEW_MS = 60_000;
export const SAML_ACS_PATH = '/api/v1/auth/sso/saml/acs';
const NAMEID_PERSISTENT = 'urn:oasis:names:tc:SAML:2.0:nameid-format:persistent';
/** 불변 식별자가 아닌 NameID 형식 — 로그인마다 바뀜(transient) · 바뀌고 재사용됨(이메일, 설계 §13.6) */
const NAMEID_NOT_IMMUTABLE = ['urn:oasis:names:tc:SAML:2.0:nameid-format:transient', 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress'];

export interface SamlSetup {
  provider: SsoProviderConfig;
  /** IdP 서명 인증서(PEM) — 비밀 참조에서 읽은 값 */
  cert: string;
  /** 우리 ACS 주소(Destination · Recipient) */
  acsUrl: string;
}

const samlOf = (s: SamlSetup, cache: CacheProvider, requestId?: string) => new SAML({
  entryPoint: s.provider.entryUrl,
  issuer: s.provider.spEntityId!,
  audience: s.provider.spEntityId!,
  callbackUrl: s.acsUrl,
  idpCert: s.cert,
  idpIssuer: s.provider.issuer!,
  identifierFormat: NAMEID_PERSISTENT,
  disableRequestedAuthnContext: true,
  wantAssertionsSigned: true,
  wantAuthnResponseSigned: false,
  acceptedClockSkewMs: SAML_CLOCK_SKEW_MS,
  validateInResponseTo: ValidateInResponseTo.always,
  rejectReplayedAssertions: true,
  cacheProvider: cache,
  signatureAlgorithm: 'sha256',
  digestAlgorithm: 'sha256',
  ...(requestId ? { generateUniqueId: () => requestId } : {}),
});

/** 시작 때는 캐시를 쓰지 않는다(요청 ID는 흐름 행에 둔다) */
const noCache: CacheProvider = {
  saveAsync: async () => null, getAsync: async () => null, removeAsync: async () => null,
  consumeAsync: async () => null, saveIfAbsentAsync: async () => true,
};

/** AuthnRequest를 담은 IdP 주소(HTTP-Redirect) — RelayState = state 원문, ID = requestId(흐름 행 request_id) */
export async function samlAuthorizeUrl(s: SamlSetup, requestId: string, relayState: string): Promise<string> {
  return samlOf(s, noCache, requestId).getAuthorizeUrlAsync(relayState, {});
}

export type SamlResult =
  | { ok: true; subject: string; issuer: string; claims: Record<string, unknown> }
  | { ok: false; reason: Extract<SsoFailReason, 'signature' | 'issuer' | 'audience' | 'in_response_to' | 'assertion_expired' | 'replay' | 'no_subject' | 'idp_error'>; detail: string };

/** node-saml 오류 → 실패 원인(감사에만 — 화면은 오류 ID만) */
export function samlFailReason(e: unknown): Exclude<SamlResult, { ok: true }>['reason'] {
  const name = (e as { constructor?: { name?: string } })?.constructor?.name ?? '';
  const m = e instanceof Error ? e.message : String(e);
  if (name === 'ReplayedAssertionError' || /already been received/i.test(m)) return 'replay';
  if (name === 'SamlStatusError' || /^Bad status code|SAML provider returned/i.test(m)) return 'idp_error';
  if (/InResponseTo/i.test(m)) return 'in_response_to';
  if (/issuer/i.test(m)) return 'issuer';
  if (/audience/i.test(m)) return 'audience';
  if (/not yet valid|expired|NotOnOrAfter|no valid subject confirmation/i.test(m)) return 'assertion_expired';
  if (/signature|signed|EncryptedAssertion|Missing SAML assertion|no ID/i.test(m)) return 'signature';
  return 'idp_error';
}

/**
 * 재생 기록 보관 끝(계약 TP4301-06) — 단언의 Conditions NotOnOrAfter · SubjectConfirmationData NotOnOrAfter 중 **늦은 것** + 시계 차 60초.
 * 라이브러리가 넘기는 값(받아들이는 마지막 시각)보다 짧아지지 않게 그 값과 큰 쪽, 터무니없는 값은 하루로 자른다(서명 검증 뒤에만 불린다).
 */
export function samlSeenUntil(xml: string, libUntilMs: number): number {
  const all = (re: RegExp) => [...xml.matchAll(re)].map((m) => Date.parse(m[1]!)).filter((x) => Number.isFinite(x));
  const later = Math.max(...all(/<(?:[A-Za-z0-9_-]+:)?Conditions\b[^>]*\sNotOnOrAfter="([^"]+)"/g), ...all(/<(?:[A-Za-z0-9_-]+:)?SubjectConfirmationData\b[^>]*\sNotOnOrAfter="([^"]+)"/g), -Infinity);
  return Number.isFinite(later) ? Math.max(libUntilMs, Math.min(later + SAML_CLOCK_SKEW_MS, libUntilMs + 86_400_000)) : libUntilMs;
}

/** 응답 바깥 요소의 Destination(있으면) — 우리 ACS 주소와 달라야 할 까닭이 없다(다른 SP로 간 응답을 옮겨 오는 것 막기) */
const decoded = (samlResponse: string): string => Buffer.from(samlResponse, 'base64').toString('utf8');
function responseDestination(xml: string): string | null {
  const root = /<(?:[A-Za-z0-9_-]+:)?Response\b([^>]*)>/.exec(xml)?.[1] ?? '';
  return /\sDestination\s*=\s*"([^"]*)"/.exec(root)?.[1] ?? null;
}

/**
 * Response 검증 — requestId = 흐름 행의 AuthnRequest ID(InResponseTo가 이것이어야 한다), seen = 단언 ID 재생 기록(넣었으면 true, 이미 있으면 false).
 * 발급자는 설정 값과 글자 그대로 같아야 한다(rules ssoIssuerMatches는 부르는 쪽이 한 번 더 본다).
 */
export async function samlValidate(
  s: SamlSetup, samlResponse: string, requestId: string,
  seen: (issuer: string, assertionId: string, expiresAtMs: number) => Promise<boolean>,
): Promise<SamlResult> {
  const xml = decoded(samlResponse);
  const dest = responseDestination(xml);
  if (dest !== null && dest !== s.acsUrl) return { ok: false, reason: 'audience', detail: 'Destination mismatch' };
  // InResponseTo(응답 · SubjectConfirmationData)는 이 흐름의 요청 ID 하나만 받는다(흐름 행은 이미 소비됐다 — 한 번만, 수명은 흐름 행 600초가 정했다).
  // 라이브러리는 값을 ‘요청을 만든 시각’으로 읽는다 — 수명 판정은 흐름 행이 했으므로 지금 시각을 준다
  const known = (k: string | null) => (k !== null && k === requestId ? new Date().toISOString() : null);
  const cache: CacheProvider = {
    saveAsync: async () => null,
    getAsync: async (k) => known(k),
    removeAsync: async () => null,
    consumeAsync: async (k) => known(k),
    saveIfAbsentAsync: async (key, _value, expiresAtMs) => {
      const [kind, issuer, id] = JSON.parse(key) as [string, string, string];
      if (kind !== 'assertion' || typeof id !== 'string' || !id) return false;
      return seen(issuer, id, samlSeenUntil(xml, expiresAtMs));
    },
  };
  let profile: Profile | null;
  try {
    ({ profile } = await samlOf(s, cache).validatePostResponseAsync({ SAMLResponse: samlResponse }));
  } catch (e) {
    return { ok: false, reason: samlFailReason(e), detail: e instanceof Error ? e.message.slice(0, 200) : 'error' };
  }
  if (!profile) return { ok: false, reason: 'idp_error', detail: 'no profile' };
  const subject = typeof profile.nameID === 'string' ? profile.nameID : '';
  if (!subject || NAMEID_NOT_IMMUTABLE.includes(profile.nameIDFormat)) return { ok: false, reason: 'no_subject', detail: `NameID format ${profile.nameIDFormat}` };
  const claims: Record<string, unknown> = { ...(profile as unknown as Record<string, unknown>) };
  return { ok: true, subject, issuer: profile.issuer, claims };
}
