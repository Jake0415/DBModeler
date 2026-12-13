import { createHash, createSign, generateKeyPairSync, type KeyObject } from 'node:crypto';
import { SignedXml } from 'xml-crypto';

/**
 * SSO 시험 고정물(T-P4-302) — 모의 IdP 없이 IdP가 보낼 값을 시험 안에서 만든다.
 * 키는 시험 때마다 새로 만든다(저장소에 개인 키를 두지 않는다). SAML 검증 쪽에는 IdP 공개 키(PEM)를 인증서 자리에 넣는다.
 */
export interface TestKey { privatePem: string; publicPem: string; key: KeyObject; jwk: Record<string, unknown> }
export function testKey(kid = 'k1'): TestKey {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return {
    privatePem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    key: privateKey,
    jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' },
  };
}

// ---- SAML
export interface SamlOpts {
  issuer: string; audience: string; acsUrl: string; inResponseTo: string; subject: string;
  /** null이면 Format 속성을 넣지 않는다 */
  nameIdFormat?: string | null; assertionId?: string; destination?: string | null;
  /** Destination 속성을 작은따옴표로 */
  singleQuote?: boolean;
  /** bearer SubjectConfirmationData Recipient(기본 acsUrl) */
  recipient?: string;
  /** 지금부터 몇 초 뒤까지 유효(음수면 이미 지남) */
  validSec?: number; notBeforeSec?: number;
  /** bearer SubjectConfirmationData NotOnOrAfter(초 — 기본 validSec) */
  scdValidSec?: number;
  attrs?: Record<string, string>;
  /** 서명 안 함 */
  unsigned?: boolean;
  /** 서명한 뒤 고친다(위조) */
  tamper?: (xml: string) => string;
  /** 응답 발급자(단언 발급자와 다르게) */
  responseIssuer?: string;
}
const iso = (sec: number) => new Date(Date.now() + sec * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
export const NAMEID_PERSISTENT = 'urn:oasis:names:tc:SAML:2.0:nameid-format:persistent';
export const NAMEID_TRANSIENT = 'urn:oasis:names:tc:SAML:2.0:nameid-format:transient';

/** base64 SAMLResponse — 단언을 IdP 키로 서명(enveloped · exc-c14n · RSA-SHA256) */
export function samlResponse(key: TestKey, o: SamlOpts): string {
  const aid = o.assertionId ?? `_a${createHash('sha1').update(String(Math.random())).digest('hex')}`;
  const valid = o.validSec ?? 300, nb = o.notBeforeSec ?? -60;
  const q = o.singleQuote ? "'" : '"';
  const dest = o.destination === null ? '' : ` Destination=${q}${o.destination ?? o.acsUrl}${q}`;
  const fmt = o.nameIdFormat === null ? '' : ` Format="${o.nameIdFormat ?? NAMEID_PERSISTENT}"`;
  const attrs = Object.entries(o.attrs ?? {}).map(([k, v]) => `<saml:Attribute Name="${k}"><saml:AttributeValue>${v}</saml:AttributeValue></saml:Attribute>`).join('');
  const assertion =
    `<saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="${aid}" Version="2.0" IssueInstant="${iso(0)}">` +
    `<saml:Issuer>${o.issuer}</saml:Issuer>` +
    `<saml:Subject><saml:NameID${fmt}>${o.subject}</saml:NameID>` +
    `<saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData InResponseTo="${o.inResponseTo}" NotOnOrAfter="${iso(o.scdValidSec ?? valid)}" Recipient="${o.recipient ?? o.acsUrl}"/></saml:SubjectConfirmation></saml:Subject>` +
    `<saml:Conditions NotBefore="${iso(nb)}" NotOnOrAfter="${iso(valid)}"><saml:AudienceRestriction><saml:Audience>${o.audience}</saml:Audience></saml:AudienceRestriction></saml:Conditions>` +
    `<saml:AuthnStatement AuthnInstant="${iso(0)}" SessionIndex="_s1"><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement>` +
    (attrs ? `<saml:AttributeStatement>${attrs}</saml:AttributeStatement>` : '') +
    `</saml:Assertion>`;
  let xml =
    `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_r${aid.slice(2)}" Version="2.0" IssueInstant="${iso(0)}"${dest} InResponseTo="${o.inResponseTo}">` +
    `<saml:Issuer>${o.responseIssuer ?? o.issuer}</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>${assertion}</samlp:Response>`;
  if (!o.unsigned) {
    const sig = new SignedXml({ privateKey: key.privatePem, signatureAlgorithm: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256', canonicalizationAlgorithm: 'http://www.w3.org/2001/10/xml-exc-c14n#' });
    sig.addReference({
      xpath: "//*[local-name(.)='Assertion']", digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha256',
      transforms: ['http://www.w3.org/2000/09/xmldsig#enveloped-signature', 'http://www.w3.org/2001/10/xml-exc-c14n#'],
    });
    sig.computeSignature(xml, { location: { reference: "//*[local-name(.)='Assertion']/*[local-name(.)='Issuer']", action: 'after' } });
    xml = sig.getSignedXml();
  }
  if (o.tamper) xml = o.tamper(xml);
  return Buffer.from(xml, 'utf8').toString('base64');
}

// ---- OIDC
const b64u = (v: Buffer | string) => Buffer.from(v).toString('base64url');
/** RS256 JWT */
export function jwt(key: TestKey, claims: Record<string, unknown>, kid = String(key.jwk.kid)): string {
  const h = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
  const p = b64u(JSON.stringify(claims));
  const s = createSign('RSA-SHA256').update(`${h}.${p}`).sign(key.key);
  return `${h}.${p}.${b64u(s)}`;
}

export interface FakeOidc {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  /** 마지막 토큰 요청 본문 */
  lastToken: URLSearchParams | null;
  /** 다음 토큰 응답의 id_token 클레임을 바꾼다 */
  idClaims: (base: Record<string, unknown>) => Record<string, unknown>;
  userinfo: Record<string, unknown> | null;
  /** id_token 서명 키(기본 = 발행 키) */
  signWith: TestKey;
  nonce: string | null;
}
/** 가짜 IdP — 발견 문서 · JWKS · 토큰 · UserInfo 응답만(네트워크 없음) */
export function fakeOidc(issuer: string, clientId: string, key: TestKey): FakeOidc {
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
  const base = issuer.replace(/\/$/, '');
  const f: FakeOidc = {
    lastToken: null, userinfo: null, signWith: key, nonce: null, idClaims: (c) => c,
    fetch: async (url, init) => {
      const u = new URL(url);
      if (u.pathname.endsWith('/.well-known/openid-configuration')) {
        return json({
          issuer, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, jwks_uri: `${base}/jwks`, userinfo_endpoint: `${base}/userinfo`,
          response_types_supported: ['code'], subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'],
          code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
        });
      }
      if (u.pathname === `${new URL(base).pathname.replace(/\/$/, '')}/jwks`) return json({ keys: [key.jwk] });
      if (u.pathname.endsWith('/token')) {
        const body = new URLSearchParams(String(init.body ?? ''));
        f.lastToken = body;
        const now = Math.floor(Date.now() / 1000);
        const claims = f.idClaims({ iss: issuer, aud: clientId, sub: 'sub-1', iat: now, exp: now + 300, nonce: f.nonce, preferred_username: 'sso1' });
        return json({ access_token: 'at-1', token_type: 'Bearer', expires_in: 300, id_token: jwt(f.signWith, claims, String(key.jwk.kid)) });
      }
      if (u.pathname.endsWith('/userinfo')) return json(f.userinfo ?? { sub: 'sub-1' });
      return new Response('not found', { status: 404 });
    },
  };
  return f;
}
