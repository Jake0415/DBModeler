// 시험 API 프로세스의 모의 IdP SSO 값(T-P4-G6S3 · F-1434 · D-156) — scripts/playwright-reporters.mjs mockIdpServerEnv · serverEnv
// 관문(main .env에 SSO 값 없음)에서도 SSO 시험이 스스로 설정을 갖추게 한다. 비밀 폴더는 드라이브 없는 POSIX 절대 경로여야 domain secretsDirFromEnv가 받는다.
import { describe, expect, it } from 'vitest';
import { effectiveSsoProvider } from '@neodb/rules';
import { mockIdpServerEnv, posixNoDrive, serverEnv } from '../playwright-reporters.mjs';
import { mockIdpCaFile } from '../../e2e/fixtures/mock-idp';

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

// F-1501 — 다른 드라이브 · UNC · 상대 경로라 SSO 설정을 넣지 못하면 조용히 넘어가지 않고 실행 전에 이유 · 고칠 방법을 알린다
describe('mockIdpServerEnv — 넣지 못하는 경로 진단(F-1501)', () => {
  const cases: Array<[string, Record<string, string>, string, RegExp]> = [
    ['MOCK_IDP_DATA_DIR가 다른 드라이브', { MOCK_IDP_DATA_DIR: 'D:\\x' }, 'C:\\repo', /MOCK_IDP_DATA_DIR\(D:\\x\).*다른 드라이브.*C:/],
    ['MOCK_IDP_DATA_DIR가 UNC', { MOCK_IDP_DATA_DIR: '\\\\srv\\share\\idp' }, 'C:\\repo', /MOCK_IDP_DATA_DIR\(\\\\srv\\share\\idp\).*UNC/],
    ['MOCK_IDP_DATA_DIR가 상대 경로', { MOCK_IDP_DATA_DIR: 'infra/idp' }, 'C:\\repo', /MOCK_IDP_DATA_DIR\(infra\/idp\).*절대 경로/],
    ['저장소 자체가 UNC', {}, '\\\\srv\\share\\repo', /저장소\(\\\\srv\\share\\repo\).*UNC/],
  ];
  for (const [name, env, root, msg] of cases) {
    it(`${name} — 값 없음 + 경고 한 번(이유 · NEODB_SECRETS_DIR 안내)`, () => {
      const warns: string[] = [];
      expect(mockIdpServerEnv(env, root, (m: string) => warns.push(m))).toEqual({});
      expect(warns).toHaveLength(1);
      expect(warns[0]).toMatch(msg);
      expect(warns[0]).toMatch(/SSO 시험.*NEODB_SECRETS_DIR/);
    });
  }
  it('넣을 수 있거나 사람이 정한 값이 있으면 경고하지 않는다', () => {
    const warns: string[] = [];
    mockIdpServerEnv({}, 'C:\\repo', (m: string) => warns.push(m));
    mockIdpServerEnv({ MOCK_IDP_DATA_DIR: 'C:\\idp' }, 'C:\\repo', (m: string) => warns.push(m));
    mockIdpServerEnv({ NEODB_SECRETS_DIR: '/run/secrets', MOCK_IDP_DATA_DIR: 'D:\\x' }, 'C:\\repo', (m: string) => warns.push(m));
    expect(warns).toEqual([]);
  });
});

// F-1500 — 시험 IdP 제어 요청의 CA = MOCK_IDP_CA_FILE → MOCK_IDP_DATA_DIR/tls-ca.pem(API와 같은 데이터 폴더) → 기본 폴더
describe('mockIdpCaFile — API와 같은 CA 파일(F-1500)', () => {
  it('MOCK_IDP_CA_FILE이 가장 먼저', () => {
    expect(mockIdpCaFile({ MOCK_IDP_CA_FILE: 'C:\\ca\\x.pem', MOCK_IDP_DATA_DIR: 'C:\\idp' })).toBe('C:\\ca\\x.pem');
  });
  it('MOCK_IDP_DATA_DIR를 바꾸면 그 폴더의 tls-ca.pem(API NODE_EXTRA_CA_CERTS와 같은 파일)', () => {
    const f = mockIdpCaFile({ MOCK_IDP_DATA_DIR: 'C:\\idp-data' });
    expect(f.replace(/\\/g, '/')).toBe('C:/idp-data/tls-ca.pem');
    const api = mockIdpServerEnv({ MOCK_IDP_DATA_DIR: 'C:\\idp-data' }, 'C:\\repo');
    expect(f.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')).toBe(api.NODE_EXTRA_CA_CERTS);
  });
  it('둘 다 없으면 저장소 infra/data/mock-idp/tls-ca.pem', () => {
    expect(mockIdpCaFile({}).replace(/\\/g, '/')).toMatch(/\/infra\/data\/mock-idp\/tls-ca\.pem$/);
  });
});
