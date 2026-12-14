// 모의 IdP E2E 고정물(T-P4-306) — infra/dev/mock-idp/server.mjs(개발 compose: infra/dev/compose.sso-mail.yml)를 쓰는 시험용 도우미.
// 사용 예(307):
//   test.use({ ignoreHTTPSErrors: true }); // 브라우저는 시험 전용 CA를 모른다(Node 쪽은 MOCK_IDP_CA_FILE · NODE_EXTRA_CA_CERTS)
//   await mockIdpNext({ user: 'tsso1', fault: 'expired', proto: 'saml' }); // 다음 한 번 — 로그인 화면 없이 바로 응답
//   또는 IdP 로그인 화면에서: await mockIdpLogin(page, { user: 'tsso1', fault: 'none' });
// 거절 사례 이름과 우리 쪽 실패 원인(domain SsoFailReason)의 대응은 docs/arch/02-dev-setup.md ‘SSO · 메일 시험 도구’ 표.
import { existsSync, readFileSync } from 'node:fs';
import { request } from 'node:https';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';

/** 서버 users.mjs와 같아야 한다(scripts/test/mock-idp.test.ts가 확인) */
export const MOCK_IDP_USERS = Object.freeze([
  { key: 'tsso1', sub: 'mock-sub-0001', loginId: 'tsso1', employeeNo: 'E1001', name: 'SSO 시험 사용자 1', note: 'SSO 계정(연결 클레임으로 첫 연결)' },
  { key: 'tsso2', sub: 'mock-sub-0002', loginId: 'tsso2', employeeNo: 'E1002', name: 'SSO 시험 사용자 2', note: 'SSO 계정' },
  { key: 'tsso1-reused', sub: 'mock-sub-9001', loginId: 'tsso1', employeeNo: 'E1001', name: 'SSO 재할당 ID', note: 'IdP가 같은 로그인 ID를 다른 불변 식별자로 재사용 → link_conflict' },
  { key: 'tadm', sub: 'mock-sub-0100', loginId: 'tadm', employeeNo: 'E0100', name: '로컬 관리자', note: 'ID · 비밀번호 계정 → local_account(자동 연결 안 함)' },
  { key: 'tstop', sub: 'mock-sub-0101', loginId: 'tstop', employeeNo: 'E0101', name: '중지 계정', note: '중지 계정 → stopped' },
  { key: 'texp', sub: 'mock-sub-0102', loginId: 'texp', employeeNo: 'E0102', name: '기한 지난 계정', note: '사용 기한 지남 → account_expired' },
  { key: 'nobody', sub: 'mock-sub-0404', loginId: 'nobody-sso', employeeNo: 'E0404', name: '없는 계정', note: '우리 쪽 계정 없음 → unlinked' },
] as const);
export type MockIdpUserKey = (typeof MOCK_IDP_USERS)[number]['key'];

export const MOCK_IDP_FAULTS = {
  saml: ['none', 'bad_signature', 'unsigned', 'expired', 'wrong_audience', 'wrong_issuer', 'in_response_to_mismatch', 'replay', 'idp_error'],
  oidc: ['none', 'bad_signature', 'expired', 'wrong_audience', 'wrong_issuer', 'nonce_mismatch', 'nonce_reuse', 'sub_mismatch', 'idp_error'],
} as const;
export type MockIdpFault = (typeof MOCK_IDP_FAULTS)['saml' | 'oidc'][number];

/** timeoutMs = 요청 하나의 시작 ~ 본문 끝 제한 시간(기본 10초, TP4306-06 · R02) */
export interface MockIdpConn { baseUrl?: string; ca?: string; timeoutMs?: number }
/** 모의 IdP 바깥 주소(MOCK_IDP_URL, 기본 https://localhost:18443) */
export const mockIdpUrl = (): string => (process.env.MOCK_IDP_URL ?? 'https://localhost:18443').replace(/\/+$/, '');
/** 시험 전용 TLS CA(MOCK_IDP_CA_FILE, 기본 infra/data/mock-idp/tls-ca.pem — 모의 IdP가 처음 시작할 때 만든다) */
// F-1500 — MOCK_IDP_CA_FILE → MOCK_IDP_DATA_DIR/tls-ca.pem(시험 API의 NODE_EXTRA_CA_CERTS와 같은 파일, scripts/playwright-reporters.mjs mockIdpServerEnv) → 기본 폴더
export function mockIdpCaFile(env: Record<string, string | undefined> = process.env): string {
  if (env.MOCK_IDP_CA_FILE) return env.MOCK_IDP_CA_FILE;
  if (env.MOCK_IDP_DATA_DIR) return `${env.MOCK_IDP_DATA_DIR.replace(/[\\/]+$/, '')}/tls-ca.pem`;
  return resolve(__dirname, '..', '..', 'infra', 'data', 'mock-idp', 'tls-ca.pem');
}
export function mockIdpCa(): string | undefined {
  const f = mockIdpCaFile();
  return existsSync(f) ? readFileSync(f, 'utf8') : undefined;
}

function callJson(method: string, path: string, body: unknown, c: MockIdpConn = {}): Promise<{ status: number; json: unknown }> {
  const url = `${(c.baseUrl ?? mockIdpUrl()).replace(/\/+$/, '')}${path}`;
  const data = body === undefined ? undefined : JSON.stringify(body);
  const ms = c.timeoutMs ?? 10_000;
  return new Promise((ok, fail) => {
    // 요청 시작부터 본문 수신 끝까지 하나의 기한(TP4306-R02) — 조금씩 들어오는 응답도 ms 뒤에는 끊는다
    const timeout = new Error(`모의 IdP 응답 제한 시간 ${ms}ms 초과: ${method} ${path}`);
    const done = (f: () => void) => { clearTimeout(deadline); f(); };
    const r = request(url, { method, ca: c.ca ?? mockIdpCa(), headers: data ? { 'content-type': 'application/json' } : {} }, (res) => {
      let s = '';
      res.setEncoding('utf8');
      res.on('data', (x) => (s += x));
      res.on('error', (e) => done(() => fail(e)));
      res.on('end', () => done(() => {
        try { ok({ status: res.statusCode ?? 0, json: s ? JSON.parse(s) : null }); } catch { fail(new Error(`모의 IdP 응답이 JSON이 아닙니다: ${method} ${path} ${res.statusCode}`)); }
      }));
    });
    const deadline = setTimeout(() => { r.destroy(timeout); fail(timeout); }, ms);
    r.on('error', (e) => done(() => fail(e === timeout ? e : new Error(`모의 IdP(${url})에 닿지 않습니다 — infra/dev/compose.sso-mail.yml을 띄웠는지 확인: ${e.message}`))));
    r.end(data);
  });
}

/**
 * 다음 로그인 한 번을 정한다(로그인 화면 없이 바로 응답). key = OIDC client_id 또는 SAML SP entityID — 동시에 도는 다른 worktree 시험과 섞이지 않게 넣는 것을 권한다.
 * proto를 비우면 SAML · OIDC 어느 쪽이든 먼저 오는 요청에 쓴다.
 */
export async function mockIdpNext(n: { user: MockIdpUserKey; fault?: MockIdpFault; proto?: 'saml' | 'oidc'; key?: string }, c?: MockIdpConn): Promise<void> {
  const r = await callJson('POST', '/_mock/next', { fault: 'none', ...n }, c);
  if (r.status !== 201) throw new Error(`모의 IdP 다음 사례 설정 실패 ${r.status}: ${JSON.stringify(r.json)}`);
}
/** 대기 사례 · 흐름 · 직전 응답 기록을 비운다(키 · 인증서는 그대로) */
export async function mockIdpReset(c?: MockIdpConn): Promise<void> {
  const r = await callJson('POST', '/_mock/reset', {}, c);
  if (r.status !== 200) throw new Error(`모의 IdP 초기화 실패 ${r.status}`);
}
export interface MockIdpState { issuer: { oidc: string; saml: string }; clientId: string; nameIdMode: 'login' | 'sub'; next: unknown[]; recent: Array<{ at: string; proto: string; user: string; fault: string }> }
export async function mockIdpState(c?: MockIdpConn): Promise<MockIdpState> {
  return (await callJson('GET', '/_mock/state', undefined, c)).json as MockIdpState;
}

/** IdP 로그인 화면(브라우저가 IdP로 이동한 뒤)에서 사용자 · 거절 사례를 골라 로그인 */
export async function mockIdpLogin(page: Page, o: { user: MockIdpUserKey; fault?: MockIdpFault }): Promise<void> {
  await page.getByLabel('시험 사용자').selectOption(o.user);
  await page.getByLabel('거절 사례').selectOption(o.fault ?? 'none');
  await page.getByRole('button', { name: '로그인' }).click();
}

/**
 * API(302)에 줄 SSO 설정 값 — 모의 IdP 기본값. 비밀값 · 키 내용은 담지 않고 **파일 경로만**(비밀 참조, D-136 ③: 파일은 NEODB_SECRETS_DIR 아래여야 한다).
 * SAML 연결 클레임은 uid(NameID는 불변 식별자 sub — persistent). OIDC는 비워 두면 preferred_username.
 * dataDir = API가 보는 모의 IdP 데이터 폴더(기본 infra/data/mock-idp 절대 경로 — NEODB_SECRETS_DIR를 이 폴더로 두면 된다).
 */
export function mockIdpSsoEnv(proto: 'saml' | 'oidc', o: { baseUrl?: string; dataDir?: string; spEntityId?: string; clientId?: string } = {}): Record<string, string> {
  const base = (o.baseUrl ?? mockIdpUrl()).replace(/\/+$/, '');
  // 드라이브 없는 POSIX 경로(F-1434) — 비밀 참조 범위 검사(domain secretsDirFromEnv)는 `/`로 시작하는 경로만 받는다. 시험 API 값은 scripts/playwright-reporters.mjs mockIdpServerEnv와 같다
  const dir = (o.dataDir ?? (process.env.MOCK_IDP_DATA_DIR || undefined) ?? resolve(__dirname, '..', '..', 'infra', 'data', 'mock-idp')).replace(/\\/g, '/').replace(/^[A-Za-z]:(?=\/)/, '');
  return proto === 'saml'
    ? { entryUrl: `${base}/saml/sso`, NEODB_SSO_ISSUER: `${base}/saml/metadata`, NEODB_SSO_SP_ENTITY_ID: o.spEntityId ?? 'urn:neodb:dev:sp', NEODB_SSO_IDP_CERT_FILE: `${dir}/saml-idp.pem`, NEODB_SSO_ID_CLAIM: 'uid', NEODB_SECRETS_DIR: dir, NODE_EXTRA_CA_CERTS: `${dir}/tls-ca.pem` }
    : { entryUrl: base, NEODB_SSO_ISSUER: base, NEODB_SSO_CLIENT_ID: o.clientId ?? 'neodb-dev', NEODB_SSO_CLIENT_SECRET_FILE: `${dir}/oidc-client-secret`, NEODB_SECRETS_DIR: dir, NODE_EXTRA_CA_CERTS: `${dir}/tls-ca.pem` };
}
