// 시험 API 프로세스의 모의 IdP SSO 값(T-P4-G6S3 · F-1434 · D-156) — scripts/playwright-reporters.mjs mockIdpServerEnv · serverEnv
// 관문(main .env에 SSO 값 없음)에서도 SSO 시험이 스스로 설정을 갖추게 한다. 비밀 폴더는 드라이브 없는 POSIX 절대 경로여야 domain secretsDirFromEnv가 받는다.
import { describe, expect, it } from 'vitest';
import { effectiveSsoProvider } from '@neodb/rules';
import { mockIdpServerEnv, posixNoDrive, serverEnv } from '../playwright-reporters.mjs';

const SAML = { protocol: 'saml' as const, entryUrl: 'https://localhost:18443/saml/sso', issuer: null, clientId: null, spEntityId: null, certRef: null, clientSecretRef: null, idClaim: null };

describe('posixNoDrive — 드라이브 없는 POSIX 절대 경로', () => {
  it('Windows 경로는 같은 드라이브일 때만 드라이브를 떼고 / 로', () => {
    expect(posixNoDrive('C:\\Users\\a\\repo\\infra\\data\\mock-idp', 'C:\\Users\\a\\repo')).toBe('/Users/a/repo/infra/data/mock-idp');
    expect(posixNoDrive('c:/Users/a/x', 'C:/Users/a/repo')).toBe('/Users/a/x');
    expect(posixNoDrive('D:\\data\\mock-idp', 'C:\\Users\\a\\repo'), '다른 드라이브는 API 작업 폴더 기준으로 풀리지 않는다').toBeNull();
  });
  it('POSIX 경로는 그대로 · 상대 경로 · UNC는 null', () => {
    expect(posixNoDrive('/home/a/repo/infra/data/mock-idp', '/home/a/repo')).toBe('/home/a/repo/infra/data/mock-idp');
    expect(posixNoDrive('infra/data', '/home/a/repo')).toBeNull();
    expect(posixNoDrive('\\\\server\\share\\x', 'C:\\repo')).toBeNull();
  });
});

describe('mockIdpServerEnv — NEODB_SECRETS_DIR가 없을 때만 모의 IdP SAML 값', () => {
  it('Windows 저장소 — 드라이브 없는 비밀 폴더 · 인증서 파일 + 발급자 · SP · 연결 클레임 · CA', () => {
    const v = mockIdpServerEnv({}, 'C:\\Users\\a\\repo');
    expect(v).toEqual({
      NEODB_SECRETS_DIR: '/Users/a/repo/infra/data/mock-idp',
      NEODB_SSO_IDP_CERT_FILE: '/Users/a/repo/infra/data/mock-idp/saml-idp.pem',
      NEODB_SSO_ISSUER: 'https://localhost:18443/saml/metadata',
      NEODB_SSO_SP_ENTITY_ID: 'urn:neodb:dev:sp',
      NEODB_SSO_ID_CLAIM: 'uid',
      NODE_EXTRA_CA_CERTS: '/Users/a/repo/infra/data/mock-idp/tls-ca.pem',
    });
    // 이 값이면 화면이 IdP 주소만 넣어도 저장 검사(rules effectiveSsoProvider)를 통과한다 — 관문 409의 원인(F-1434)
    expect(effectiveSsoProvider(SAML, v).ok).toBe(true);
  });
  it('드라이브 문자 경로를 그대로 주면 409 원인(재현) — 비밀 폴더가 기본값으로 떨어져 인증서 참조가 범위 밖', () => {
    const bad = { ...mockIdpServerEnv({}, 'C:\\Users\\a\\repo'), NEODB_SECRETS_DIR: 'C:/Users/a/repo/infra/data/mock-idp', NEODB_SSO_IDP_CERT_FILE: 'C:/Users/a/repo/infra/data/mock-idp/saml-idp.pem' };
    expect(effectiveSsoProvider(SAML, bad)).toEqual({ ok: false, missing: ['certRef'] });
  });
  it('MOCK_IDP_DATA_DIR · MOCK_IDP_URL로 바꿀 수 있다', () => {
    const v = mockIdpServerEnv({ MOCK_IDP_DATA_DIR: 'C:\\idp-data', MOCK_IDP_URL: 'https://idp.local:9443/' }, 'C:\\Users\\a\\repo');
    expect(v.NEODB_SECRETS_DIR).toBe('/idp-data');
    expect(v.NEODB_SSO_IDP_CERT_FILE).toBe('/idp-data/saml-idp.pem');
    expect(v.NEODB_SSO_ISSUER).toBe('https://idp.local:9443/saml/metadata');
  });
  it('이미 NEODB_SECRETS_DIR가 있으면(.env · 실행 명령) 아무것도 넣지 않는다 · 다른 칸도 있는 값은 덮지 않는다', () => {
    expect(mockIdpServerEnv({ NEODB_SECRETS_DIR: '/run/secrets' }, '/repo')).toEqual({});
    const v = mockIdpServerEnv({ NEODB_SSO_ISSUER: 'https://x/saml', NODE_EXTRA_CA_CERTS: '/ca.pem' }, '/repo');
    expect(v.NEODB_SSO_ISSUER).toBeUndefined();
    expect(v.NODE_EXTRA_CA_CERTS).toBeUndefined();
    expect(v.NEODB_SECRETS_DIR).toBe('/repo/infra/data/mock-idp');
  });
  it('드라이브 없는 경로로 바꿀 수 없으면(다른 드라이브) 아무것도 넣지 않는다', () => {
    expect(mockIdpServerEnv({ MOCK_IDP_DATA_DIR: 'D:\\x' }, 'C:\\repo')).toEqual({});
  });
});

describe('serverEnv — api에만 모의 IdP 값', () => {
  it('api는 모의 IdP 값을 받고 web은 받지 않는다', () => {
    const api = serverEnv({}, 'api');
    expect(api.NEODB_SECRETS_DIR).toMatch(/^\/.*\/infra\/data\/mock-idp$/);
    expect(api.NEODB_SSO_IDP_CERT_FILE).toBe(`${api.NEODB_SECRETS_DIR}/saml-idp.pem`);
    expect(serverEnv({}, 'web').NEODB_SECRETS_DIR).toBeUndefined();
  });
  it('NEODB_SECRETS_DIR가 있으면 api도 그대로', () => {
    expect(serverEnv({ NEODB_SECRETS_DIR: '/run/secrets' }, 'api').NEODB_SECRETS_DIR).toBeUndefined();
  });
});
