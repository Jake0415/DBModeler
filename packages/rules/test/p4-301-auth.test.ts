import { describe, expect, it } from 'vitest';
import {
  authOptionsOf, authPolicyAuditWhy, breakGlassAdmins, breakGlassCheck, canUseSsoOnly, effectiveSsoProvider, ipAllowed, passwordAge, passwordLoginGate,
  pwChangeReason, sessionRemaining, ssoAccountState, ssoFlowCheck, ssoGate, ssoLinkDecision,
} from '../src/index.js';

/** T-P4-301 인증 판정(순수 함수) — 흐름 구현은 302(api) · 화면은 304가 같은 함수를 쓴다 */
const admin = { id: 'tadm', status: 'active' as const, roles: ['admin'], auth: 'local' as const, hasPassword: true };
const NOW = new Date('2026-12-13T03:00:00Z');

describe('T-P4-301 인증 모드별 로그인 허용', () => {
  it('[BH-login-019] ID만 · 겸용은 ID · 비밀번호 로그인 허용, 비상 로그인 경로는 SSO만일 때만', () => {
    expect(passwordLoginGate('local', { breakGlass: false, eligible: false })).toBe('ok');
    expect(passwordLoginGate('both', { breakGlass: false, eligible: false })).toBe('ok');
    expect(passwordLoginGate('both', { breakGlass: true, eligible: true })).toBe('break_glass_off');
    expect(passwordLoginGate('local', { breakGlass: true, eligible: true })).toBe('break_glass_off');
  });
  it('[BH-login-020][BH-login-026] SSO만이면 일반 로그인 거절 · 비상 로그인은 자격 있는 Admin만', () => {
    expect(passwordLoginGate('sso', { breakGlass: false, eligible: true })).toBe('sso_only');
    expect(passwordLoginGate('sso', { breakGlass: true, eligible: false })).toBe('sso_only');
    expect(passwordLoginGate('sso', { breakGlass: true, eligible: true })).toBe('ok');
  });
  it('[BH-login-022] SSO 시작은 ID만 모드에서 거절(sso_off)', () => {
    expect(ssoGate('local')).toBe('sso_off');
    expect(ssoGate('both')).toBe('ok');
    expect(ssoGate('sso')).toBe('ok');
  });
  it('[BH-login-019][BH-login-020] 로그인 화면 공개 값 — 모드 · 프로토콜 이름만(IdP 주소 · 발급자 없음)', () => {
    expect(authOptionsOf({ mode: 'local', sso: null })).toEqual({ mode: 'local', protocol: null, protocolLabel: null });
    const o = authOptionsOf({ mode: 'sso', sso: { protocol: 'saml', entryUrl: 'https://sso.kda.local' } });
    expect(o).toEqual({ mode: 'sso', protocol: 'saml', protocolLabel: 'SAML 2.0' });
    expect(JSON.stringify(o)).not.toContain('sso.kda.local');
  });
  it('인증 방식 변경 감사 사유 = 목업 settings 569줄 ‘이전 → 이후 · 프로토콜’', () => {
    expect(authPolicyAuditWhy('local', { mode: 'both', sso: { protocol: 'oidc' } })).toBe('ID · 비밀번호 → ID · 비밀번호 + SSO(선택) · OIDC');
    expect(authPolicyAuditWhy('sso', { mode: 'local', sso: null })).toBe('SSO만 (관리자 비상 로그인 허용) → ID · 비밀번호');
  });
});

describe('T-P4-301 비상 로그인 자격', () => {
  it('[BH-login-024] 사용 중 · Admin · ID · 비밀번호 계정 · 허용 접속 경로(비면 제한 없음)', () => {
    expect(breakGlassCheck(admin, [], '10.1.2.3')).toEqual({ ok: true });
    expect(breakGlassCheck({ ...admin, roles: ['da'] }, [], null)).toEqual({ ok: false, why: 'not_admin' });
    expect(breakGlassCheck({ ...admin, status: 'stopped' }, [], null)).toEqual({ ok: false, why: 'not_active' });
    expect(breakGlassCheck({ ...admin, status: 'locked' }, [], null)).toEqual({ ok: false, why: 'not_active' });
    expect(breakGlassCheck({ ...admin, auth: 'sso' }, [], null)).toEqual({ ok: false, why: 'sso_account' });
    expect(breakGlassCheck({ ...admin, hasPassword: false }, [], null)).toEqual({ ok: false, why: 'no_password' });
    expect(breakGlassCheck(admin, ['10.0.0.0/8'], '192.168.0.9')).toEqual({ ok: false, why: 'network' });
    expect(breakGlassCheck(admin, ['10.0.0.0/8'], null)).toEqual({ ok: false, why: 'network' });
    expect(breakGlassCheck(admin, ['10.0.0.0/8', '192.168.0.9'], '::ffff:192.168.0.9')).toEqual({ ok: true });
  });
  it('접속 경로 — IPv4 · CIDR 경계', () => {
    expect(ipAllowed('10.255.255.255', ['10.0.0.0/8'])).toBe(true);
    expect(ipAllowed('11.0.0.0', ['10.0.0.0/8'])).toBe(false);
    expect(ipAllowed('172.16.5.4', ['172.16.0.0/12'])).toBe(true);
    expect(ipAllowed('172.32.0.1', ['172.16.0.0/12'])).toBe(false);
    expect(ipAllowed('8.8.8.8', ['0.0.0.0/0'])).toBe(true);
    expect(ipAllowed('fe80::1', ['10.0.0.0/8'])).toBe(false);
    expect(ipAllowed('anything', [])).toBe(true);
  });
  it('SSO만으로 바꾸기 — 비상 로그인할 수 있는 Admin(사용 중 · ID · 비밀번호)이 한 명 이상 있어야(목업 569줄)', () => {
    const users = [admin, { ...admin, id: 'a2', auth: 'sso' as const }, { ...admin, id: 'a3', status: 'stopped' as const }, { ...admin, id: 'd1', roles: ['da'] }];
    expect(breakGlassAdmins(users)).toEqual(['tadm']);
    expect(canUseSsoOnly(users)).toBe(true);
    expect(canUseSsoOnly(users.slice(1))).toBe(false);
  });
});

describe('T-P4-301 비밀번호 기한 · 세션 남은 시간', () => {
  it('[BH-login-029] 바꾼 지 설정 일수(기본 90)를 넘으면 기한 지남 — 날짜 경계', () => {
    expect(passwordAge('2026-09-14T03:00:00Z', NOW, 90)).toEqual({ ageDays: 90, expired: false });
    expect(passwordAge('2026-09-13T02:59:59Z', NOW, 90)).toEqual({ ageDays: 91, expired: true });
    expect(passwordAge(new Date('2026-12-01T00:00:00Z'), NOW, 90)).toEqual({ ageDays: 12, expired: false });
    expect(passwordAge(null, NOW, 90)).toEqual({ ageDays: null, expired: false });
    expect(passwordAge('2026-12-14T00:00:00Z', NOW, 90)).toEqual({ ageDays: 0, expired: false });
  });
  it('[BH-login-029] 바꾸기 이유 — 임시 비밀번호가 먼저, SSO 계정은 없음', () => {
    expect(pwChangeReason({ auth: 'local', pwTemp: true, pwAt: NOW }, NOW, 90)).toBe('temp');
    expect(pwChangeReason({ auth: 'local', pwTemp: false, pwAt: '2026-01-01T00:00:00Z' }, NOW, 90)).toBe('expired');
    expect(pwChangeReason({ auth: 'local', pwTemp: false, pwAt: '2026-12-01T00:00:00Z' }, NOW, 90)).toBeNull();
    expect(pwChangeReason({ auth: 'sso', pwTemp: false, pwAt: '2020-01-01T00:00:00Z' }, NOW, 90)).toBeNull();
  });
  it('[BH-_shell-061] 남은 시간 — 유휴 30분 · 5분 전 알림 · 절대 만료가 먼저면 그때', () => {
    const at = (min: number) => new Date(NOW.getTime() - min * 60000);
    const far = new Date(NOW.getTime() + 8 * 3600000);
    expect(sessionRemaining({ lastSeen: at(10), expiresAt: far }, NOW, 30, 5)).toEqual({ endsAt: new Date(NOW.getTime() + 20 * 60000).toISOString(), remainMs: 20 * 60000, warn: false, ended: false });
    expect(sessionRemaining({ lastSeen: at(25), expiresAt: far }, NOW, 30, 5)).toMatchObject({ remainMs: 5 * 60000, warn: true, ended: false });
    expect(sessionRemaining({ lastSeen: at(30), expiresAt: far }, NOW, 30, 5)).toMatchObject({ remainMs: 0, warn: false, ended: true });
    const soon = new Date(NOW.getTime() + 3 * 60000);
    expect(sessionRemaining({ lastSeen: NOW, expiresAt: soon }, NOW, 30, 5)).toMatchObject({ endsAt: soon.toISOString(), remainMs: 3 * 60000, warn: true });
  });
});

describe('T-P4-301 SSO 돌아오기 판정', () => {
  const flow = { expiresAt: new Date(NOW.getTime() + 60000), consumedAt: null, bindHash: 'h1' };
  it('흐름 행 — 없음 · 다른 브라우저 = state, 수명 지남 = expired, 이미 씀 = replay(재생 막기)', () => {
    expect(ssoFlowCheck(flow, NOW, 'h1')).toBe('ok');
    expect(ssoFlowCheck(null, NOW, 'h1')).toBe('state');
    expect(ssoFlowCheck(flow, NOW, 'other')).toBe('state');
    expect(ssoFlowCheck(flow, NOW, null)).toBe('state');
    expect(ssoFlowCheck({ ...flow, expiresAt: NOW }, NOW, 'h1')).toBe('expired');
    expect(ssoFlowCheck({ ...flow, consumedAt: NOW }, NOW, 'h1')).toBe('replay');
  });
  it('계정 연결 — 발급자 + 불변 식별자로만, 처음은 연결 클레임 값 = 로그인 ID인 계정, 이메일로 찾지 않는다', () => {
    expect(ssoLinkDecision({ subject: '', linkedUserId: null, claimUser: null })).toEqual({ kind: 'fail', reason: 'no_subject' });
    expect(ssoLinkDecision({ subject: 's-1', linkedUserId: 'tda', claimUser: null })).toEqual({ kind: 'login', userId: 'tda' });
    expect(ssoLinkDecision({ subject: 's-1', linkedUserId: 'tda', claimUser: { id: 'other', linkedSubject: null } })).toEqual({ kind: 'login', userId: 'tda' });
    expect(ssoLinkDecision({ subject: 's-1', linkedUserId: null, claimUser: null })).toEqual({ kind: 'fail', reason: 'unlinked' });
    expect(ssoLinkDecision({ subject: 's-1', linkedUserId: null, claimUser: { id: 'tda', linkedSubject: null } })).toEqual({ kind: 'link', userId: 'tda' });
    expect(ssoLinkDecision({ subject: 's-1', linkedUserId: null, claimUser: { id: 'tda', linkedSubject: 's-0' } })).toEqual({ kind: 'fail', reason: 'link_conflict' });
  });
  it('[BH-login-023] IdP가 확인한 계정 상태 — 중지 · 기한 지남만 거절(로컬 잠금은 그대로 — 목업 69줄)', () => {
    expect(ssoAccountState({ status: 'active', until: null }, '2026-12-13')).toBeNull();
    expect(ssoAccountState({ status: 'locked', until: null }, '2026-12-13')).toBeNull();
    expect(ssoAccountState({ status: 'stopped', until: null }, '2026-12-13')).toBe('stopped');
    expect(ssoAccountState({ status: 'active', until: '2026-12-12' }, '2026-12-13')).toBe('account_expired');
    expect(ssoAccountState({ status: 'active', until: '2026-12-13' }, '2026-12-13')).toBeNull();
  });
  it('공급자 설정 — 비운 칸은 환경 변수, SAML은 발급자 · 인증서, OIDC는 클라이언트 id · 비밀값 참조가 있어야 쓸 수 있다', () => {
    const saml = { protocol: 'saml' as const, entryUrl: 'https://sso.kda.local/saml', issuer: null, clientId: null, spEntityId: null, certRef: null, clientSecretRef: null, idClaim: null };
    expect(effectiveSsoProvider(saml, {})).toEqual({ ok: false, missing: ['issuer', 'certRef'] });
    const env = { NEODB_SSO_ISSUER: 'https://sso.kda.local', NEODB_SSO_IDP_CERT_FILE: '/run/secrets/idp.pem' };
    expect(effectiveSsoProvider(saml, env)).toEqual({ ok: true, provider: { ...saml, issuer: 'https://sso.kda.local', certRef: 'file:/run/secrets/idp.pem' } });
    expect(effectiveSsoProvider(saml, { ...env, NEODB_SSO_IDP_CERT_FILE: 'not-a-path' })).toEqual({ ok: false, missing: ['certRef'] });
    const oidc = { ...saml, protocol: 'oidc' as const, entryUrl: 'https://idp.kda.local', clientId: 'neodb', clientSecretRef: 'env:NEODB_OIDC_SECRET' };
    expect(effectiveSsoProvider(oidc, {})).toEqual({ ok: true, provider: { ...oidc, issuer: 'https://idp.kda.local' } });
    expect(effectiveSsoProvider({ ...oidc, clientId: null, clientSecretRef: null }, {})).toEqual({ ok: false, missing: ['clientId', 'clientSecretRef'] });
    expect(effectiveSsoProvider({ ...oidc, idClaim: null }, { NEODB_SSO_ID_CLAIM: 'email' })).toEqual({ ok: false, missing: ['idClaim'] });
  });
});
