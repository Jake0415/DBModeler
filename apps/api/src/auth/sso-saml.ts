import { SAML, ValidateInResponseTo, type CacheProvider, type Profile } from '@node-saml/node-saml';
// XML 파서 — node-saml이 쓰는 것(@xmldom/xmldom + 오류 처리)을 그대로(새 의존성 없음 — 301 잠금 파일)
import { parseDomFromString } from '@node-saml/node-saml/lib/xml.js';
import type { SsoFailReason, SsoProviderConfig } from '@neodb/domain';

/**
 * SAML 2.0(T-P4-302) — @node-saml/node-saml(301이 잠금 파일에 넣음)로 AuthnRequest(HTTP-Redirect)를 만들고 돌아온 Response(HTTP-POST)를 검증한다.
 * 계약(auth-sso 조각 authSsoSamlAcs ②): 서명(IdP 인증서 — **단언 서명 필수**, 서명 안 된 단언 거절) · 발급자 = 설정 issuer · Audience = 우리 SP entityID ·
 * InResponseTo = 흐름 request_id · NotBefore/NotOnOrAfter(시계 차 60초) · Destination ③ 단언 ID 재생 막기(iam.sso_seen) ④ 불변 식별자 = NameID.
 * 흐름 행 · 재생 기록 저장은 부르는 쪽(SsoService)이 넘긴 함수로 한다 — 이 모듈은 DB를 모른다.
 */
export const SAML_CLOCK_SKEW_MS = 60_000;
export const SAML_ACS_PATH = '/api/v1/auth/sso/saml/acs';
/** 불변 식별자로 받는 NameID 형식은 이것 하나(TP4302-03) — transient(로그인마다 바뀜) · 이메일(바뀌고 재사용됨, 설계 §13.6) · unspecified · 형식 없음은 거절 */
const NAMEID_PERSISTENT = 'urn:oasis:names:tc:SAML:2.0:nameid-format:persistent';
const NS_ASSERTION = 'urn:oasis:names:tc:SAML:2.0:assertion';
const NS_PROTOCOL = 'urn:oasis:names:tc:SAML:2.0:protocol';
const CM_BEARER = 'urn:oasis:names:tc:SAML:2.0:cm:bearer';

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
  // 재생 막기는 samlValidate ④가 검증된 단언 ID로(iam.sso_seen) — 계약식 만료를 쓰려고 라이브러리 캐시를 쓰지 않는다(TP4302-08)
  rejectReplayedAssertions: false,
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

/** 이 모듈이 쓰는 DOM 부분(@xmldom/xmldom — 앱 tsconfig에 DOM lib가 없다) */
interface Element {
  namespaceURI: string | null; localName: string | null; textContent: string | null;
  hasAttribute(name: string): boolean; getAttribute(name: string): string | null;
  getElementsByTagNameNS(ns: string, local: string): ArrayLike<Element>;
}
interface Document { documentElement: Element | null; getElementsByTagNameNS(ns: string, local: string): ArrayLike<Element> }
const parseXml = (xml: string): Promise<Document> => parseDomFromString(xml) as unknown as Promise<Document>;

/** SAML 요소 찾기 — 접두어와 상관없이 이름공간 + 지역 이름으로(XML 파서가 따옴표 · 공백 · 엔티티를 푼다) */
const kids = (n: Document | Element, ns: string, local: string): Element[] => Array.from(n.getElementsByTagNameNS(ns, local));
const attr = (e: Element | undefined, name: string): string | null => (e && e.hasAttribute(name) ? e.getAttribute(name) : null);
/** bearer SubjectConfirmation의 SubjectConfirmationData(웹 브라우저 SSO 프로필 — 이것만 본다) */
const bearerData = (a: Document | Element): Element[] =>
  kids(a, NS_ASSERTION, 'SubjectConfirmation').filter((c) => c.getAttribute('Method') === CM_BEARER).flatMap((c) => kids(c, NS_ASSERTION, 'SubjectConfirmationData'));

/**
 * 재생 기록 보관 끝(계약 TP4301-06) — **검증된 단언**의 Conditions NotOnOrAfter · bearer SubjectConfirmationData NotOnOrAfter 중 **늦은 것** + 시계 차 60초(TP4302-08).
 * 둘 다 없으면 null(부르는 쪽이 정한다). 서명 검증을 거친 단언 XML(profile.getAssertionXml)에만 쓴다.
 */
export async function samlSeenUntil(assertionXml: string): Promise<number | null> {
  const doc = await parseXml(assertionXml);
  const times = [...kids(doc, NS_ASSERTION, 'Conditions'), ...bearerData(doc)]
    .map((e) => attr(e, 'NotOnOrAfter')).filter((v): v is string => v !== null).map((v) => Date.parse(v)).filter((x) => Number.isFinite(x));
  return times.length ? Math.max(...times) + SAML_CLOCK_SKEW_MS : null;
}

/** 단언에 만료 시각이 없을 때의 재생 기록 보관(하루) — 라이브러리는 그런 단언도 받을 수 있다 */
const SEEN_FALLBACK_MS = 86_400_000;
const decoded = (samlResponse: string): string => Buffer.from(samlResponse, 'base64').toString('utf8');
type Fail = Extract<SamlResult, { ok: false }>;

/**
 * Response 검증 — requestId = 흐름 행의 AuthnRequest ID(InResponseTo가 이것이어야 한다), seen = 단언 ID 재생 기록(넣었으면 true, 이미 있으면 false).
 * 발급자는 설정 값과 글자 그대로 같아야 한다(rules ssoIssuerMatches는 부르는 쪽이 한 번 더 본다).
 * 순서: ① 응답 Destination(XML 파서 — 있으면 ACS와 같아야, TP4302-02) ② 라이브러리 검증(서명 · 발급자 · Audience · InResponseTo · 기간)
 * ③ **검증된 단언**에서 bearer Recipient = ACS(TP4302-02) · NameID 형식 = persistent(TP4302-03) ④ 재생 기록(검증된 단언 ID · 계약식 만료 — TP4302-08).
 */
export async function samlValidate(
  s: SamlSetup, samlResponse: string, requestId: string,
  seen: (issuer: string, assertionId: string, expiresAtMs: number) => Promise<boolean>,
): Promise<SamlResult> {
  let respDoc: Document;
  try {
    respDoc = await parseXml(decoded(samlResponse));
  } catch (e) {
    return { ok: false, reason: 'idp_error', detail: `malformed XML ${e instanceof Error ? e.message.slice(0, 150) : ''}` };
  }
  // ① 다른 SP로 간 응답을 옮겨 오는 것 막기 — 바깥 Response 요소의 Destination(속성 따옴표 모양과 상관없이)
  const root = respDoc.documentElement;
  const dest = root && root.namespaceURI === NS_PROTOCOL && root.localName === 'Response' ? attr(root, 'Destination') : null;
  if (dest !== null && dest !== s.acsUrl) return { ok: false, reason: 'audience', detail: 'Destination mismatch' };
  // InResponseTo(응답 · SubjectConfirmationData)는 이 흐름의 요청 ID 하나만 받는다(흐름 행은 이미 소비됐다 — 한 번만, 수명은 흐름 행 600초가 정했다).
  // 라이브러리는 값을 ‘요청을 만든 시각’으로 읽는다 — 수명 판정은 흐름 행이 했으므로 지금 시각을 준다.
  // 재생 막기는 라이브러리 캐시가 아니라 ④에서 검증된 단언으로 한다(rejectReplayedAssertions 끔)
  const known = (k: string | null) => (k !== null && k === requestId ? new Date().toISOString() : null);
  const cache: CacheProvider = {
    saveAsync: async () => null, getAsync: async (k) => known(k), removeAsync: async () => null,
    consumeAsync: async (k) => known(k), saveIfAbsentAsync: async () => true,
  };
  let profile: Profile | null;
  try {
    ({ profile } = await samlOf(s, cache).validatePostResponseAsync({ SAMLResponse: samlResponse }));
  } catch (e) {
    return { ok: false, reason: samlFailReason(e), detail: e instanceof Error ? e.message.slice(0, 200) : 'error' };
  }
  if (!profile) return { ok: false, reason: 'idp_error', detail: 'no profile' };
  const checked = await verifiedAssertion(s, profile);
  if (!checked.ok) return checked;
  const { assertion, issuer, assertionId, untilMs } = checked;
  // ④ 재생 막기 — (발급자, 단언 ID)를 한 번만
  if (!(await seen(issuer, assertionId, untilMs))) return { ok: false, reason: 'replay', detail: 'assertion already received' };
  const nameId = kids(assertion, NS_ASSERTION, 'NameID')[0];
  const claims: Record<string, unknown> = { ...(profile as unknown as Record<string, unknown>) };
  return { ok: true, subject: (nameId?.textContent ?? '').trim(), issuer, claims };
}

/** ③ 서명 검증을 거친 단언(profile.getAssertionXml)만 읽는다 — 응답 원문의 다른 단언 · 바깥 값은 믿지 않는다 */
async function verifiedAssertion(s: SamlSetup, profile: Profile): Promise<Fail | { ok: true; assertion: Element; issuer: string; assertionId: string; untilMs: number }> {
  const xml = profile.getAssertionXml?.();
  if (!xml) return { ok: false, reason: 'signature', detail: 'no verified assertion' };
  const doc = await parseXml(xml);
  const assertion = doc.documentElement;
  if (!assertion || assertion.namespaceURI !== NS_ASSERTION || assertion.localName !== 'Assertion') return { ok: false, reason: 'signature', detail: 'no verified assertion' };
  // bearer 확인 — 하나 이상이고, 모두 Recipient = 우리 ACS(라이브러리는 불일치를 경고만 한다)
  const bearers = bearerData(assertion);
  if (!bearers.length) return { ok: false, reason: 'assertion_expired', detail: 'no bearer subject confirmation' };
  if (bearers.some((b) => attr(b, 'Recipient') !== s.acsUrl)) return { ok: false, reason: 'audience', detail: 'Recipient mismatch' };
  // 불변 식별자 = persistent 형식 NameID만(형식 없음 · unspecified · transient · 이메일 거절 — 설계 05 349줄)
  const nameIds = kids(assertion, NS_ASSERTION, 'NameID');
  const nameId = nameIds[0];
  const subject = (nameId?.textContent ?? '').trim();
  if (nameIds.length !== 1 || !subject || attr(nameId, 'Format') !== NAMEID_PERSISTENT) {
    return { ok: false, reason: 'no_subject', detail: `NameID format ${attr(nameId, 'Format') ?? 'none'}` };
  }
  const assertionId = attr(assertion, 'ID') ?? '';
  const issuer = (kids(assertion, NS_ASSERTION, 'Issuer')[0]?.textContent ?? '').trim();
  if (!assertionId || !issuer) return { ok: false, reason: 'signature', detail: 'assertion without ID or Issuer' };
  const untilMs = (await samlSeenUntil(xml)) ?? Date.now() + SEEN_FALLBACK_MS;
  return { ok: true, assertion, issuer, assertionId, untilMs };
}
