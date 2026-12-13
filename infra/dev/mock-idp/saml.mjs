// 모의 SAML IdP 응답 만들기(T-P4-306) — 의존성 없이 XML 서명(RSA-SHA256 · exclusive c14n · enveloped).
// 방법: 문서를 처음부터 **정규형(exc-c14n) 그대로** 쓴다 — 속성 정렬 · 빈 요소는 <a></a> · 요소 사이 공백 없음 · 네임스페이스 선언은
// exc-c14n이 그리는 자리(그 접두어를 처음 쓰는 요소)에만. 그러면 검증 쪽의 c14n(파싱(문서)) = 우리가 서명한 문자열이다.
import { createHash, randomBytes, sign } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';

export const NS = {
  samlp: 'urn:oasis:names:tc:SAML:2.0:protocol',
  saml: 'urn:oasis:names:tc:SAML:2.0:assertion',
  ds: 'http://www.w3.org/2000/09/xmldsig#',
  md: 'urn:oasis:names:tc:SAML:2.0:metadata',
};
const C14N = 'http://www.w3.org/2001/10/xml-exc-c14n#';
const ENVELOPED = 'http://www.w3.org/2000/09/xmldsig#enveloped-signature';
const RSA_SHA256 = 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256';
const SHA256 = 'http://www.w3.org/2001/04/xmlenc#sha256';

const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#xD;');
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/\t/g, '&#x9;').replace(/\n/g, '&#xA;').replace(/\r/g, '&#xD;');
/** 요소 하나 — ns: 이 요소에서 그릴 네임스페이스 선언 { 접두어: URI }, attrs: 접두어 없는 속성만(이름순 정렬 = c14n 순서) */
export function el(tag, { ns = {}, attrs = {} } = {}, ...children) {
  const nsPart = Object.keys(ns).sort().map((p) => ` xmlns:${p}="${escAttr(ns[p])}"`).join('');
  const atPart = Object.keys(attrs).filter((k) => attrs[k] !== undefined && attrs[k] !== null).sort().map((k) => ` ${k}="${escAttr(attrs[k])}"`).join('');
  return `<${tag}${nsPart}${atPart}>${children.join('')}</${tag}>`;
}
export const text = (s) => escText(s);
export const newId = () => '_' + randomBytes(16).toString('hex');
export const isoNow = (d = new Date()) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');

/**
 * 서명 요소 만들기 — canonicalWithoutSig = 서명 요소를 뺀 대상 요소(이미 정규형), id = 대상의 ID.
 * SignedInfo는 단독 정규형(apex)에서 xmlns:ds를 그리므로 서명할 문자열에는 선언을 넣고, 문서 안(ds:Signature 아래)에서는 뺀다.
 */
export function signature(canonicalWithoutSig, id, key, certPem) {
  const digest = createHash('sha256').update(canonicalWithoutSig, 'utf8').digest('base64');
  const inner = [
    el('ds:CanonicalizationMethod', { attrs: { Algorithm: C14N } }),
    el('ds:SignatureMethod', { attrs: { Algorithm: RSA_SHA256 } }),
    el('ds:Reference', { attrs: { URI: `#${id}` } },
      el('ds:Transforms', {}, el('ds:Transform', { attrs: { Algorithm: ENVELOPED } }), el('ds:Transform', { attrs: { Algorithm: C14N } })),
      el('ds:DigestMethod', { attrs: { Algorithm: SHA256 } }),
      el('ds:DigestValue', {}, digest)),
  ].join('');
  const signedInfoApex = el('ds:SignedInfo', { ns: { ds: NS.ds } }, inner);
  const sigValue = sign('sha256', Buffer.from(signedInfoApex, 'utf8'), key).toString('base64');
  return el('ds:Signature', { ns: { ds: NS.ds } },
    el('ds:SignedInfo', {}, inner),
    el('ds:SignatureValue', {}, sigValue),
    el('ds:KeyInfo', {}, el('ds:X509Data', {}, el('ds:X509Certificate', {}, pemBody(certPem)))));
}
export const pemBody = (pem) => pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');

/** 서명 넣기 — 대상 문자열에서 첫 Issuer 요소 뒤에 서명을 끼운다(스키마 순서: Issuer 다음 Signature) */
function signAfterIssuer(xml, id, key, certPem) {
  const sig = signature(xml, id, key, certPem);
  const at = xml.indexOf('</saml:Issuer>') + '</saml:Issuer>'.length;
  return xml.slice(0, at) + sig + xml.slice(at);
}

/** HTTP-Redirect 바인딩의 SAMLRequest(base64 + deflate) 풀기 → 필요한 값만(정규식 — 모의 서버라 XML 파서 없이) */
export function parseAuthnRequest(b64) {
  const raw = Buffer.from(b64, 'base64');
  let xml;
  try { xml = inflateRawSync(raw).toString('utf8'); } catch { xml = raw.toString('utf8'); }
  const attr = (n) => new RegExp(`\\s${n}="([^"]*)"`).exec(/<(?:\w+:)?AuthnRequest\b[^>]*>/.exec(xml)?.[0] ?? '')?.[1] ?? null;
  const issuer = /<(?:\w+:)?Issuer\b[^>]*>([^<]*)<\/(?:\w+:)?Issuer>/.exec(xml)?.[1] ?? null;
  return { id: attr('ID'), acsUrl: attr('AssertionConsumerServiceURL'), destination: attr('Destination'), spEntityId: issuer, xml };
}

/** SAML 고장(거절 사례) — 이름은 서버 · 고정물 · 문서가 같이 쓴다 */
export const SAML_FAULTS = ['none', 'bad_signature', 'unsigned', 'expired', 'wrong_audience', 'wrong_issuer', 'in_response_to_mismatch', 'replay', 'idp_error'];

/**
 * SAML 응답 만들기. user = 고정 시험 사용자, req = parseAuthnRequest 결과(없으면 IdP 시작).
 * 응답 · 단언 둘 다 서명한다(@node-saml 5 기본 — wantAuthnResponseSigned · wantAssertionsSigned).
 * NameID 기본 = 불변 식별자 sub(persistent — 302 계약 ④). nameIdMode 'login'은 로그인 ID를 unspecified로 보낸다(no_subject 확인용).
 * assertionId를 주면 그 단언 ID를 그대로 쓴다(replay — 새 흐름의 InResponseTo로 다시 서명해 단언 ID 재생 검사까지 가게 한다).
 */
export function buildSamlResponse({ issuer, spEntityId, acsUrl, inResponseTo, user, nameIdMode = 'sub', fault = 'none', key, certPem, now = new Date(), assertionId }) {
  const t = (sec) => isoNow(new Date(now.getTime() + sec * 1000));
  const expired = fault === 'expired';
  const respId = newId();
  const asrtId = assertionId ?? newId();
  const irt = fault === 'in_response_to_mismatch' ? newId() : inResponseTo ?? undefined;
  const iss = fault === 'wrong_issuer' ? `${issuer}/other-idp` : issuer;
  const aud = fault === 'wrong_audience' ? 'urn:neodb:test:other-sp' : spEntityId;
  const issueAt = expired ? t(-3600) : t(0);
  const statusOk = fault !== 'idp_error';
  const status = el('samlp:Status', {}, el('samlp:StatusCode', { attrs: { Value: statusOk ? 'urn:oasis:names:tc:SAML:2.0:status:Success' : 'urn:oasis:names:tc:SAML:2.0:status:Responder' } },
    ...(statusOk ? [] : [el('samlp:StatusCode', { attrs: { Value: 'urn:oasis:names:tc:SAML:2.0:status:AuthnFailed' } })])));
  let assertion = '';
  if (statusOk) {
    const nameId = nameIdMode === 'login' ? user.loginId : user.sub;
    const attrsXml = Object.entries({ uid: user.loginId, employee_no: user.employeeNo, displayName: user.name, sub: user.sub })
      .map(([n, v]) => el('saml:Attribute', { attrs: { Name: n, NameFormat: 'urn:oasis:names:tc:SAML:2.0:attrname-format:basic' } }, el('saml:AttributeValue', {}, text(v)))).join('');
    assertion = el('saml:Assertion', { ns: { saml: NS.saml }, attrs: { ID: asrtId, IssueInstant: issueAt, Version: '2.0' } },
      el('saml:Issuer', {}, text(iss)),
      el('saml:Subject', {},
        el('saml:NameID', { attrs: { Format: nameIdMode === 'login' ? 'urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified' : 'urn:oasis:names:tc:SAML:2.0:nameid-format:persistent' } }, text(nameId)),
        el('saml:SubjectConfirmation', { attrs: { Method: 'urn:oasis:names:tc:SAML:2.0:cm:bearer' } },
          el('saml:SubjectConfirmationData', { attrs: { InResponseTo: irt, NotOnOrAfter: expired ? t(-3000) : t(300), Recipient: acsUrl } }))),
      el('saml:Conditions', { attrs: { NotBefore: expired ? t(-3660) : t(-60), NotOnOrAfter: expired ? t(-3000) : t(300) } },
        el('saml:AudienceRestriction', {}, el('saml:Audience', {}, text(aud)))),
      el('saml:AuthnStatement', { attrs: { AuthnInstant: issueAt, SessionIndex: newId() } },
        el('saml:AuthnContext', {}, el('saml:AuthnContextClassRef', {}, 'urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport'))),
      el('saml:AttributeStatement', {}, attrsXml));
    if (fault !== 'unsigned') assertion = signAfterIssuer(assertion, asrtId, key, certPem);
  }
  let response = el('samlp:Response', { ns: { samlp: NS.samlp }, attrs: { Destination: acsUrl, ID: respId, InResponseTo: irt, IssueInstant: issueAt, Version: '2.0' } },
    el('saml:Issuer', { ns: { saml: NS.saml } }, text(iss)), status, assertion);
  if (fault !== 'unsigned') response = signAfterIssuer(response, respId, key, certPem);
  // 서명 틀림 = 서명한 뒤 단언 내용을 바꾼다(응답 · 단언 두 서명의 다이제스트가 모두 어긋남)
  if (fault === 'bad_signature') response = response.replace(/(<saml:NameID\b[^>]*>)([^<]*)/, (_, a, v) => `${a}${v}-tampered`);
  return { xml: response, id: respId, assertionId: asrtId };
}

/** IdP 메타데이터(HTTP-Redirect SSO 엔드포인트 · 서명 인증서) */
export function idpMetadata({ issuer, ssoUrl, certPem }) {
  return '<?xml version="1.0" encoding="UTF-8"?>' + el('md:EntityDescriptor', { ns: { md: NS.md }, attrs: { entityID: issuer } },
    el('md:IDPSSODescriptor', { attrs: { WantAuthnRequestsSigned: 'false', protocolSupportEnumeration: NS.samlp } },
      el('md:KeyDescriptor', { attrs: { use: 'signing' } },
        el('ds:KeyInfo', { ns: { ds: NS.ds } }, el('ds:X509Data', {}, el('ds:X509Certificate', {}, pemBody(certPem))))),
      el('md:NameIDFormat', {}, 'urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified'),
      el('md:NameIDFormat', {}, 'urn:oasis:names:tc:SAML:2.0:nameid-format:persistent'),
      el('md:SingleSignOnService', { attrs: { Binding: 'urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect', Location: ssoUrl } }),
      el('md:SingleSignOnService', { attrs: { Binding: 'urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST', Location: ssoUrl } })));
}
