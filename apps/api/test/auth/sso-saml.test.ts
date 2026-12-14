import { describe, expect, it } from 'vitest';
import type { SsoProviderConfig } from '@neodb/domain';
import { samlAuthorizeUrl, samlFailReason, samlSeenUntil, samlValidate } from '../../src/auth/sso-saml.js';
import { NAMEID_TRANSIENT, samlResponse, testKey, type SamlOpts } from './sso-fixtures.js';

// T-P4-302 — SAML 응답 검증(모의 IdP 없이 시험 안에서 서명한 응답으로). 추적: BH-login-022 · 023(실패 돌아오기 원인 — 화면 확인은 304)
const idp = testKey(), other = testKey();
const ISS = 'https://idp.kda.test/saml', SP = 'https://neodb.kda.test', ACS = 'https://neodb.kda.test/api/v1/auth/sso/saml/acs', REQ = '_req1';
const provider: SsoProviderConfig = { protocol: 'saml', entryUrl: 'https://idp.kda.test/sso', issuer: ISS, clientId: null, spEntityId: SP, certRef: 'file:/run/secrets/idp.pem', clientSecretRef: null, idClaim: null };
const setup = { provider, cert: idp.publicPem, acsUrl: ACS };
const base: SamlOpts = { issuer: ISS, audience: SP, acsUrl: ACS, inResponseTo: REQ, subject: 'persist-1' };

/** 재생 기록 흉내 — 같은 (발급자, 단언 ID)는 한 번만 */
const seenStore = () => {
  const s = new Map<string, number>();
  const fn = async (issuer: string, id: string, exp: number) => {
    const k = `${issuer}|${id}`;
    if (s.has(k)) return false;
    s.set(k, exp);
    return true;
  };
  return Object.assign(fn, { store: s });
};
const run = (o: Partial<SamlOpts> & { key?: typeof idp } = {}, req = REQ, seen = seenStore()) => samlValidate(setup, samlResponse(o.key ?? idp, { ...base, ...o }), req, seen);

describe('[T-P4-302] SAML 응답 검증', () => {
  it('[BH-login-022] 서명 · 발급자 · Audience · InResponseTo · 기간이 맞으면 NameID(불변 식별자)와 속성을 돌려준다', async () => {
    const seen = seenStore();
    const r = await run({ attrs: { employee_no: 'E100' } }, REQ, seen);
    expect(r).toMatchObject({ ok: true, subject: 'persist-1', issuer: ISS });
    if (r.ok) expect(r.claims.employee_no).toBe('E100');
    // 재생 기록 보관 시각 = 단언이 받아들여지는 마지막 시각 + 시계 차 60초(지금 + 300초 + 60초 근처)
    const exp = [...seen.store.values()][0]!;
    expect(exp).toBeGreaterThan(Date.now() + 300_000);
    expect(exp).toBeLessThanOrEqual(Date.now() + 361_000);
  });

  it('[BH-login-023] 서명 위조 — 다른 키로 서명 · 서명 뒤 내용 바꿈 · 서명 없음은 signature', async () => {
    expect(await run({ key: other })).toMatchObject({ ok: false, reason: 'signature' });
    expect(await run({ tamper: (x) => x.replace('persist-1', 'persist-2') })).toMatchObject({ ok: false, reason: 'signature' });
    expect(await run({ unsigned: true })).toMatchObject({ ok: false, reason: 'signature' });
  });

  it('[BH-login-023] 재생 — 같은 단언 ID는 두 번째에 replay', async () => {
    const seen = seenStore();
    const xml = samlResponse(idp, { ...base, assertionId: '_same' });
    expect((await samlValidate(setup, xml, REQ, seen)).ok).toBe(true);
    expect(await samlValidate(setup, xml, REQ, seen)).toMatchObject({ ok: false, reason: 'replay' });
  });

  it('[BH-login-023] InResponseTo가 이 흐름의 요청 ID가 아니면 in_response_to', async () => {
    expect(await run({}, '_other-request')).toMatchObject({ ok: false, reason: 'in_response_to' });
  });

  it('[BH-login-023] Audience(우리 SP entityID) 불일치 · Destination 불일치는 audience', async () => {
    expect(await run({ audience: 'https://evil.test' })).toMatchObject({ ok: false, reason: 'audience' });
    expect(await run({ destination: 'https://other-sp.test/acs' })).toMatchObject({ ok: false, reason: 'audience' });
  });

  it('[BH-login-023] TP4302-02 Destination은 XML 파서로 — 작은따옴표 속성도 대조 · bearer Recipient ≠ ACS면 audience', async () => {
    expect(await run({ destination: 'https://other-sp.test/acs', singleQuote: true })).toMatchObject({ ok: false, reason: 'audience' });
    expect((await run({ singleQuote: true })).ok).toBe(true);
    expect(await run({ recipient: 'https://other-sp.test/acs' })).toMatchObject({ ok: false, reason: 'audience' });
  });

  it('[BH-login-023] 발급자 불일치는 issuer', async () => {
    expect(await run({ issuer: 'https://evil-idp.test', responseIssuer: 'https://evil-idp.test' })).toMatchObject({ ok: false, reason: 'issuer' });
  });

  it('[BH-login-023] 만료(NotOnOrAfter가 시계 차 60초보다 더 지남) · 아직 유효하지 않음은 assertion_expired', async () => {
    expect(await run({ validSec: -120 })).toMatchObject({ ok: false, reason: 'assertion_expired' });
    expect(await run({ notBeforeSec: 600 })).toMatchObject({ ok: false, reason: 'assertion_expired' });
    // 시계 차 안(30초 전 만료)은 받아들인다
    expect((await run({ validSec: -30 })).ok).toBe(true);
  });

  it('[BH-login-023] TP4302-03 NameID는 persistent 형식만 — transient · 이메일 · unspecified · 형식 없음은 no_subject', async () => {
    expect(await run({ nameIdFormat: NAMEID_TRANSIENT })).toMatchObject({ ok: false, reason: 'no_subject' });
    expect(await run({ nameIdFormat: 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress' })).toMatchObject({ ok: false, reason: 'no_subject' });
    expect(await run({ nameIdFormat: 'urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified' })).toMatchObject({ ok: false, reason: 'no_subject' });
    expect(await run({ nameIdFormat: null })).toMatchObject({ ok: false, reason: 'no_subject' });
  });

  it('[BH-login-022] AuthnRequest 주소 — IdP 주소로, RelayState = state, ID = 흐름 요청 ID', async () => {
    const url = new URL(await samlAuthorizeUrl(setup, '_req-xyz', 'state-abc'));
    expect(url.origin + url.pathname).toBe('https://idp.kda.test/sso');
    expect(url.searchParams.get('RelayState')).toBe('state-abc');
    const { inflateRawSync } = await import('node:zlib');
    const req = inflateRawSync(Buffer.from(url.searchParams.get('SAMLRequest')!, 'base64')).toString('utf8');
    expect(req).toContain('ID="_req-xyz"');
    expect(req).toContain(`AssertionConsumerServiceURL="${ACS}"`);
    expect(req).toContain(`<saml:Issuer xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">${SP}</saml:Issuer>`);
  });

  it('[BH-login-023] TP4302-08 재생 기록 보관 끝 = 검증된 단언의 Conditions · bearer SubjectConfirmationData NotOnOrAfter 중 늦은 것 + 60초(계약식 그대로)', async () => {
    const A = 'xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"';
    const xml = (c: string, s: string) => `<saml:Assertion ${A}><saml:Subject><saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData InResponseTo='_r' NotOnOrAfter='${s}'/></saml:SubjectConfirmation></saml:Subject><saml:Conditions NotBefore="x" NotOnOrAfter="${c}"/></saml:Assertion>`;
    const t = Date.parse('2026-12-13T00:00:00Z');
    expect(await samlSeenUntil(xml('2026-12-13T00:05:00Z', '2026-12-13T00:10:00Z'))).toBe(t + 600_000 + 60_000);
    expect(await samlSeenUntil(xml('2026-12-13T00:10:00Z', '2026-12-13T00:05:00Z'))).toBe(t + 600_000 + 60_000);
    // 하루 상한 없음 — 계약식(늦은 값 + 60초) 그대로
    expect(await samlSeenUntil(xml('2099-01-01T00:00:00Z', '2026-12-13T00:05:00Z'))).toBe(Date.parse('2099-01-01T00:00:00Z') + 60_000);
    expect(await samlSeenUntil(`<saml:Assertion ${A}/>`)).toBeNull();
  });

  it('[BH-login-023] TP4302-08 검증 경로 — 재생 기록 보관 끝은 SubjectConfirmationData가 더 늦으면 그 값 + 60초', async () => {
    const seen = seenStore();
    expect((await run({ validSec: 300, scdValidSec: 900 }, REQ, seen)).ok).toBe(true);
    const exp = [...seen.store.values()][0]!;
    expect(exp).toBeGreaterThan(Date.now() + 900_000);
    expect(exp).toBeLessThanOrEqual(Date.now() + 961_000);
  });

  it('오류 문구 → 원인(알 수 없는 오류는 idp_error)', () => {
    expect(samlFailReason(new Error('SAML provider returned Responder error: x'))).toBe('idp_error');
    expect(samlFailReason(new Error('Bad status code: x'))).toBe('idp_error');
    expect(samlFailReason(new Error('something else'))).toBe('idp_error');
    expect(samlFailReason('str')).toBe('idp_error');
  });
});
