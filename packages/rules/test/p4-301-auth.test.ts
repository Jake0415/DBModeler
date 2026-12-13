import { describe, expect, it } from 'vitest';
import {
  authOptionsOf, authPolicyAuditWhy, breakGlassAdmins, breakGlassCheck, canUseSsoOnly, effectiveSsoProvider, ipAllowed, passwordAge, passwordLoginGate,
  pwChangeReason, sessionRemaining, ssoAccountState, ssoFlowCheck, ssoGate, ssoLinkDecision, ssoPolicySaveCheck,
  sha256Hex, ssoIssuerMatches, authPolicySavePlan,
} from '../src/index.js';
import { AUTH_POLICY_CONFLICT_TEXT, AUTH_POLICY_LIMITS, parseAuthPolicy, sha256Hex as domainSha256Hex } from '@neodb/domain';

describe('T-P4-301 수정 5 — 본문 → 파싱 → 저장 → 읽기 → 발급자 결정 → iss 비교(TP4301-R10 · R03 · R11)', () => {
  const RAW = 'https://IDP.example.test:443/realm';
  const NORM = 'https://idp.example.test/realm';
  const pub = { NEODB_PUBLIC_URL: 'https://neodb.kda.local' };
  const sso = { protocol: 'oidc', issuer: '', entryUrl: RAW, clientId: 'neodb', clientSecretRef: 'env:NEODB_SSO_CLIENT_SECRET' };
  const body = { mode: 'both', sso };
  it('발급자를 비운 OIDC — 저장 값은 IdP 주소 원문, 발급자 = 원문(원문 iss 통과 · 정규화 iss 실패), 접속 주소 = 정규화 값', () => {
    const plan = authPolicySavePlan(body, pub);
    expect(plan).toMatchObject({ ok: true, status: 200, store: { mode: 'both', sso: { entryUrl: RAW, issuer: null } } });
    if (!plan.ok) throw new Error('plan');
    // 저장 → 읽기(행 모양 그대로 — DB 칸은 통합 시험 p4-301-auth)
    const read = JSON.parse(JSON.stringify(plan.store)) as typeof plan.store;
    const e = effectiveSsoProvider(read.sso!, pub);
    expect(e).toMatchObject({ ok: true, provider: { entryUrl: NORM, issuer: RAW } });
    const iss = e.ok ? e.provider.issuer! : '';
    expect(ssoIssuerMatches(iss, RAW)).toBe(true);
    expect(ssoIssuerMatches(iss, NORM)).toBe(false);
    // 파싱 결과를 그대로 넘겨도(저장 전) 같은 발급자 · 접속 주소, 공급자 값에 entryUrlRaw는 싣지 않는다
    const p = parseAuthPolicy(body);
    const pe = p.ok ? effectiveSsoProvider(p.value.sso!, pub) : null;
    expect(pe).toMatchObject({ ok: true, provider: { entryUrl: NORM, issuer: RAW } });
    expect(pe?.ok && Object.keys(pe.provider)).not.toContain('entryUrlRaw');
    // 환경 변수 발급자가 있으면 IdP 주소 원문보다 먼저(우선순위 유지)
    expect(effectiveSsoProvider(read.sso!, { ...pub, NEODB_SSO_ISSUER: NORM })).toMatchObject({ ok: true, provider: { entryUrl: NORM, issuer: NORM } });
  });
  it('저장 경로(PUT /auth/policy) — 앞뒤 공백 IdP 주소는 400 VALIDATION_FORMAT sso.entryUrl(저장 값 없음), 모자란 설정은 409 sso_config_incomplete', () => {
    for (const bad of [' https://sso.kda.local/saml', 'https://sso.kda.local/saml ', '\thttps://sso.kda.local/saml', `${RAW}\n`]) {
      const r = authPolicySavePlan({ mode: 'both', sso: { ...sso, entryUrl: bad } }, pub);
      expect(r, JSON.stringify(bad)).toMatchObject({ ok: false, status: 400, error: { code: 'VALIDATION_FORMAT', field: 'sso.entryUrl' } });
      expect(r, JSON.stringify(bad)).not.toHaveProperty('store');
    }
    expect(authPolicySavePlan({ mode: 'both', sso: { ...sso, entryUrl: '  ' } }, pub)).toMatchObject({ ok: false, status: 400, error: { code: 'VALIDATION_REQUIRED_INPUT', field: 'sso.entryUrl' } });
    // TP4301-R13(301b) — 스킴은 소문자 https:// 만(DB 제약 auth_policy_url_ck · 응답 스키마 pattern과 같은 규칙). 대문자 · 섞임 = 400, 저장 값 없음
    for (const bad of ['HTTPS://idp.example.test/realm', 'Https://idp.example.test/realm', 'httpS://idp.example.test/realm']) {
      const r = authPolicySavePlan({ mode: 'both', sso: { ...sso, entryUrl: bad } }, pub);
      expect(r, bad).toMatchObject({ ok: false, status: 400, error: { code: 'VALIDATION_FORMAT', field: 'sso.entryUrl' } });
      expect(r, bad).not.toHaveProperty('store');
    }
    expect(authPolicySavePlan({ mode: 'both', sso: { ...sso, entryUrl: 'https://IDP.example.test:443/realm' } }, pub)).toMatchObject({ ok: true, status: 200, store: { sso: { entryUrl: 'https://IDP.example.test:443/realm' } } });
    // TP4301-R15(301b 수정 1) — 소문자 스킴 제한은 IdP 주소 입력(sso.entryUrl)에만. 명시한 OIDC 발급자 · NEODB_PUBLIC_URL의 대문자 스킴은 RFC 3986 §3.1대로 대소문자 무시
    for (const ISS of ['HTTPS://idp.example.test/realm', 'Https://idp.example.test/realm']) {
      const upPub = { NEODB_PUBLIC_URL: 'HTTPS://NEODB.kda.local' };
      const plan = authPolicySavePlan({ mode: 'both', sso: { ...sso, entryUrl: NORM, issuer: ISS } }, upPub);
      expect(plan, ISS).toMatchObject({ ok: true, status: 200, store: { sso: { entryUrl: NORM, issuer: ISS } } });
      if (!plan.ok) throw new Error(ISS);
      expect(effectiveSsoProvider(plan.store.sso!, upPub), ISS).toEqual({ ok: true, provider: expect.objectContaining({ issuer: ISS, entryUrl: NORM }), callbackUrl: 'https://neodb.kda.local/api/v1/auth/sso/oidc/callback' });
      expect(effectiveSsoProvider({ ...plan.store.sso!, issuer: null }, { ...upPub, NEODB_SSO_ISSUER: ISS }), ISS).toMatchObject({ ok: true, provider: { issuer: ISS } });
    }
    expect(authPolicySavePlan({ mode: 'both', sso: { ...sso, extra: 1 } }, pub)).toMatchObject({ ok: false, status: 400, error: { code: 'VALIDATION_MALFORMED' } });
    expect(authPolicySavePlan(body, {})).toEqual({ ok: false, status: 409, error: { code: 'CONFLICT_STATE', message: AUTH_POLICY_CONFLICT_TEXT.sso_config_incomplete, detail: { reason: 'sso_config_incomplete' } } });
    expect(authPolicySavePlan({ mode: 'local', sso: null }, {})).toEqual({ ok: true, status: 200, store: { mode: 'local', sso: null, breakGlassNets: [] } });
    // 비밀 참조 범위는 환경의 비밀 폴더로 본다(parseAuthPolicy와 같은 범위)
    expect(authPolicySavePlan({ mode: 'both', sso: { ...sso, clientSecretRef: 'file:/etc/ssl/private/key.pem' } }, pub)).toMatchObject({ ok: false, status: 400, error: { field: 'sso.clientSecretRef' } });
    expect(authPolicySavePlan({ mode: 'both', sso: { ...sso, clientSecretRef: 'file:/etc/ssl/private/key.pem' } }, { ...pub, NEODB_SECRETS_DIR: '/etc/ssl/private' })).toMatchObject({ ok: true, status: 200 });
  });
  it('NEODB_SSO_ISSUER — 다듬지 않고 원문 검사, 공백 · 제어 문자가 섞이면 발급자 모자람(TP4301-R11)', () => {
    const stored = { protocol: 'oidc' as const, entryUrl: NORM, issuer: null, clientId: 'neodb', spEntityId: null, certRef: null, clientSecretRef: 'env:NEODB_SSO_CLIENT_SECRET', idClaim: null };
    for (const bad of [` ${NORM}`, `${NORM} `, `${NORM}\n`, '   ']) {
      expect(effectiveSsoProvider(stored, { ...pub, NEODB_SSO_ISSUER: bad }), JSON.stringify(bad)).toEqual({ ok: false, missing: ['issuer'] });
      expect(authPolicySavePlan(body, { ...pub, NEODB_SSO_ISSUER: bad }), JSON.stringify(bad)).toMatchObject({ ok: false, status: 409 });
    }
    const saml = { protocol: 'saml' as const, entryUrl: 'https://sso.kda.local/saml', issuer: null, clientId: null, spEntityId: 'https://neodb.kda.local', certRef: 'file:/run/secrets/idp.pem', clientSecretRef: null, idClaim: null };
    expect(effectiveSsoProvider(saml, { NEODB_SSO_ISSUER: ' urn:kda:idp' })).toEqual({ ok: false, missing: ['issuer'] });
    expect(effectiveSsoProvider(saml, { NEODB_SSO_ISSUER: 'urn:kda:idp' })).toMatchObject({ ok: true, provider: { issuer: 'urn:kda:idp' } });
    expect(effectiveSsoProvider(saml, { NEODB_SSO_ISSUER: 'urn:kda:idp|bad' })).toEqual({ ok: false, missing: ['issuer'] });
  });
});

/** T-P4-301 인증 판정(순수 함수) — 흐름 구현은 302(api) · 화면은 304가 같은 함수를 쓴다 */
const admin = { id: 'tadm', status: 'active' as const, roles: ['admin'], auth: 'local' as const, hasPassword: true, until: null as string | null, pwTemp: false, lockUntil: null as string | null };
const NOW = new Date('2026-12-13T03:00:00Z');
const TODAY = '2026-12-13';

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
    expect(breakGlassCheck(admin, [], '10.1.2.3', NOW, TODAY)).toEqual({ ok: true });
    expect(breakGlassCheck({ ...admin, roles: ['da'] }, [], null, NOW, TODAY)).toEqual({ ok: false, why: 'not_admin' });
    expect(breakGlassCheck({ ...admin, status: 'stopped' }, [], null, NOW, TODAY)).toEqual({ ok: false, why: 'stopped' });
    expect(breakGlassCheck({ ...admin, status: 'locked' }, [], null, NOW, TODAY)).toEqual({ ok: false, why: 'locked' });
    expect(breakGlassCheck({ ...admin, auth: 'sso' }, [], null, NOW, TODAY)).toEqual({ ok: false, why: 'sso_account' });
    expect(breakGlassCheck({ ...admin, hasPassword: false }, [], null, NOW, TODAY)).toEqual({ ok: false, why: 'no_password' });
    expect(breakGlassCheck(admin, ['10.0.0.0/8'], '192.168.0.9', NOW, TODAY)).toEqual({ ok: false, why: 'network' });
    expect(breakGlassCheck(admin, ['10.0.0.0/8'], null, NOW, TODAY)).toEqual({ ok: false, why: 'network' });
    expect(breakGlassCheck(admin, ['10.0.0.0/8', '192.168.0.9'], '::ffff:192.168.0.9', NOW, TODAY)).toEqual({ ok: true });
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
    expect(breakGlassAdmins(users, NOW, TODAY)).toEqual(['tadm']);
    expect(canUseSsoOnly(users, NOW, TODAY)).toBe(true);
    expect(canUseSsoOnly(users.slice(1), NOW, TODAY)).toBe(false);
  });
  it('[BH-login-020][BH-login-026] 지정 관리자 = local Admin 중 실제로 로그인할 수 있는 사람만 — 사용 기한 지남 · 임시 비밀번호 · 잠김 · 중지는 자격 없음(D-136 ①)', () => {
    // 경계: 사용 기한 = 쓸 수 있는 마지막 날(오늘까지는 됨, 어제면 지남)
    expect(breakGlassCheck({ ...admin, until: TODAY }, [], null, NOW, TODAY)).toEqual({ ok: true });
    expect(breakGlassCheck({ ...admin, until: '2026-12-12' }, [], null, NOW, TODAY)).toEqual({ ok: false, why: 'account_expired' });
    expect(breakGlassCheck({ ...admin, pwTemp: true }, [], null, NOW, TODAY)).toEqual({ ok: false, why: 'temp_password' });
    // 실패 잠금 — 풀리는 때가 지금보다 뒤면 잠김, 지났으면 자격 있음
    expect(breakGlassCheck({ ...admin, lockUntil: '2026-12-13T03:05:00Z' }, [], null, NOW, TODAY)).toEqual({ ok: false, why: 'locked' });
    expect(breakGlassCheck({ ...admin, lockUntil: '2026-12-13T03:00:00Z' }, [], null, NOW, TODAY)).toEqual({ ok: true });
    // 기한 지난 Admin · 임시 비밀번호 Admin만 남으면 SSO만으로 바꿀 수 없다(저장은 409 no_break_glass_admin)
    const left = [{ ...admin, id: 'old', until: '2026-12-01' }, { ...admin, id: 'tmp', pwTemp: true }, { ...admin, id: 'lck', status: 'locked' as const }, { ...admin, id: 'stp', status: 'stopped' as const }];
    expect(breakGlassAdmins(left, NOW, TODAY)).toEqual([]);
    expect(canUseSsoOnly(left, NOW, TODAY)).toBe(false);
    expect(canUseSsoOnly([...left, admin], NOW, TODAY)).toBe(true);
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
    expect(ssoLinkDecision({ subject: 's-1', linkedUserId: 'tda', claimUser: { id: 'other', auth: 'sso', linkedSubject: null } })).toEqual({ kind: 'login', userId: 'tda' });
    expect(ssoLinkDecision({ subject: 's-1', linkedUserId: null, claimUser: null })).toEqual({ kind: 'fail', reason: 'unlinked' });
    expect(ssoLinkDecision({ subject: 's-1', linkedUserId: null, claimUser: { id: 'tda', auth: 'sso', linkedSubject: null } })).toEqual({ kind: 'link', userId: 'tda' });
    expect(ssoLinkDecision({ subject: 's-1', linkedUserId: null, claimUser: { id: 'tda', auth: 'sso', linkedSubject: 's-0' } })).toEqual({ kind: 'fail', reason: 'link_conflict' });
  });
  it('첫 연결은 인증 방식이 SSO인 계정만 — local 계정은 같은 로그인 ID 클레임이어도 거절(미리 넣은 연결 행이 있을 때만, D-136 ②)', () => {
    expect(ssoLinkDecision({ subject: 's-1', linkedUserId: null, claimUser: { id: 'tadm', auth: 'local', linkedSubject: null } })).toEqual({ kind: 'fail', reason: 'local_account' });
    expect(ssoLinkDecision({ subject: 's-1', linkedUserId: null, claimUser: { id: 'tda', auth: 'sso', linkedSubject: null } })).toEqual({ kind: 'link', userId: 'tda' });
    // 관리자가 local 계정에 연결 행을 미리 넣었으면 그 연결로 로그인
    expect(ssoLinkDecision({ subject: 's-1', linkedUserId: 'tadm', claimUser: { id: 'tadm', auth: 'local', linkedSubject: 's-1' } })).toEqual({ kind: 'login', userId: 'tadm' });
  });
  it('[BH-login-023] IdP가 확인한 계정 상태 — 중지 · 기한 지남만 거절(로컬 잠금은 그대로 — 목업 69줄)', () => {
    expect(ssoAccountState({ status: 'active', until: null }, '2026-12-13')).toBeNull();
    expect(ssoAccountState({ status: 'locked', until: null }, '2026-12-13')).toBeNull();
    expect(ssoAccountState({ status: 'stopped', until: null }, '2026-12-13')).toBe('stopped');
    expect(ssoAccountState({ status: 'active', until: '2026-12-12' }, '2026-12-13')).toBe('account_expired');
    expect(ssoAccountState({ status: 'active', until: '2026-12-13' }, '2026-12-13')).toBeNull();
  });
  it('공급자 설정 — 비운 칸은 환경 변수, SAML은 발급자 · SP entityID · 인증서, OIDC는 발급자 · 클라이언트 id · 비밀값 참조 · 돌아오기 주소가 있어야 쓸 수 있다(TP4301-03)', () => {
    const saml = { protocol: 'saml' as const, entryUrl: 'https://sso.kda.local/saml', issuer: null, clientId: null, spEntityId: null, certRef: null, clientSecretRef: null, idClaim: null };
    expect(effectiveSsoProvider(saml, {})).toEqual({ ok: false, missing: ['issuer', 'spEntityId', 'certRef'] });
    const env = { NEODB_SSO_ISSUER: 'https://sso.kda.local', NEODB_SSO_IDP_CERT_FILE: '/run/secrets/idp.pem', NEODB_SSO_SP_ENTITY_ID: 'https://neodb.kda.local' };
    expect(effectiveSsoProvider(saml, env)).toEqual({ ok: true, callbackUrl: null, provider: { ...saml, issuer: 'https://sso.kda.local', spEntityId: 'https://neodb.kda.local', certRef: 'file:/run/secrets/idp.pem' } });
    // spEntityId가 없으면 Audience를 검증할 수 없다 — 쓸 수 없음
    expect(effectiveSsoProvider(saml, { ...env, NEODB_SSO_SP_ENTITY_ID: undefined })).toEqual({ ok: false, missing: ['spEntityId'] });
    expect(effectiveSsoProvider(saml, { ...env, NEODB_SSO_IDP_CERT_FILE: 'not-a-path' })).toEqual({ ok: false, missing: ['certRef'] });
    // 비밀 폴더 밖 파일 · 정해지지 않은 환경 변수는 범위 밖(D-136 ③)
    expect(effectiveSsoProvider(saml, { ...env, NEODB_SSO_IDP_CERT_FILE: '/etc/ssl/private/server.key' })).toEqual({ ok: false, missing: ['certRef'] });
    expect(effectiveSsoProvider(saml, { ...env, NEODB_SECRETS_DIR: '/etc/ssl/private', NEODB_SSO_IDP_CERT_FILE: '/etc/ssl/private/server.key' })).toMatchObject({ ok: true });
    expect(effectiveSsoProvider({ ...saml, certRef: 'env:DATABASE_URL' }, env)).toEqual({ ok: false, missing: ['certRef'] });
    const oidc = { ...saml, protocol: 'oidc' as const, entryUrl: 'https://idp.kda.local', clientId: 'neodb', clientSecretRef: 'env:NEODB_SSO_CLIENT_SECRET' };
    const pub = { NEODB_PUBLIC_URL: 'https://neodb.kda.local/' };
    expect(effectiveSsoProvider(oidc, pub)).toEqual({ ok: true, callbackUrl: 'https://neodb.kda.local/api/v1/auth/sso/oidc/callback', provider: { ...oidc, issuer: 'https://idp.kda.local' } });
    expect(effectiveSsoProvider(oidc, {})).toEqual({ ok: false, missing: ['callbackUrl'] });
    expect(effectiveSsoProvider(oidc, { NEODB_PUBLIC_URL: 'http://neodb.kda.local' })).toEqual({ ok: false, missing: ['callbackUrl'] });
    expect(effectiveSsoProvider({ ...oidc, clientId: null, clientSecretRef: null }, pub)).toEqual({ ok: false, missing: ['clientId', 'clientSecretRef'] });
    expect(effectiveSsoProvider({ ...oidc, idClaim: null }, { ...pub, NEODB_SSO_ID_CLAIM: 'email' })).toEqual({ ok: false, missing: ['idClaim'] });
    expect(effectiveSsoProvider({ ...oidc, clientSecretRef: 'file:/run/secrets/../../etc/shadow' }, pub)).toEqual({ ok: false, missing: ['clientSecretRef'] });
  });
  it('인증 방식 저장 — SSO를 쓰는 모드는 공급자 설정이 완전해야(아니면 409 sso_config_incomplete), ID만은 보지 않는다(TP4301-03)', () => {
    const saml = { protocol: 'saml' as const, entryUrl: 'https://sso.kda.local/saml', issuer: 'https://sso.kda.local', clientId: null, spEntityId: null, certRef: 'file:/run/secrets/idp.pem', clientSecretRef: null, idClaim: null };
    expect(ssoPolicySaveCheck({ mode: 'sso', sso: saml }, {})).toBe('sso_config_incomplete');
    expect(ssoPolicySaveCheck({ mode: 'both', sso: saml }, {})).toBe('sso_config_incomplete');
    expect(ssoPolicySaveCheck({ mode: 'both', sso: { ...saml, spEntityId: 'https://neodb.kda.local' } }, {})).toBe('ok');
    expect(ssoPolicySaveCheck({ mode: 'sso', sso: null }, {})).toBe('sso_config_incomplete');
    expect(ssoPolicySaveCheck({ mode: 'local', sso: null }, {})).toBe('ok');
  });
  it('OIDC 돌아오기 주소가 잘못이면(URL 파서 — 포트 · 사용자 정보 · http) 저장 409 sso_config_incomplete(TP4301-R03)', () => {
    const oidc = { protocol: 'oidc' as const, entryUrl: 'https://idp.kda.local', issuer: null, clientId: 'neodb', spEntityId: null, certRef: null, clientSecretRef: 'env:NEODB_SSO_CLIENT_SECRET', idClaim: null };
    expect(ssoPolicySaveCheck({ mode: 'both', sso: oidc }, { NEODB_PUBLIC_URL: 'https://neodb.kda.local' })).toBe('ok');
    for (const bad of ['https://neodb.kda.local:99999', 'https://', 'http://neodb.kda.local', 'https://user@neodb.kda.local', 'https://neodb.kda.local#x'])
      expect(ssoPolicySaveCheck({ mode: 'both', sso: oidc }, { NEODB_PUBLIC_URL: bad }), bad).toBe('sso_config_incomplete');
    expect(ssoPolicySaveCheck({ mode: 'sso', sso: { ...oidc, clientSecretRef: null } }, { NEODB_PUBLIC_URL: 'https://neodb.kda.local', NEODB_SSO_CLIENT_SECRET_FILE: '//server/share/x' })).toBe('sso_config_incomplete');
  });
  it('수정 3 — 원본 주소의 끝 제어 문자 · 앞뒤 공백 · 사용자 정보 표기 · 생성 콜백이 무효면 409, 정상 · 기본 포트 · 경로는 통과 + 같은 콜백(TP4301-R03)', () => {
    const oidc = { protocol: 'oidc' as const, entryUrl: 'https://idp.kda.local', issuer: null, clientId: 'neodb', spEntityId: null, certRef: null, clientSecretRef: 'env:NEODB_SSO_CLIENT_SECRET', idClaim: null };
    for (const bad of ['https://neodb.kda.local\t', 'https://neodb.kda.local\n', 'https://neodb.kda.local\u0000', ' https://neodb.kda.local', 'https://neodb.kda.local ',
      'https://@neodb.kda.local', 'https://:@neodb.kda.local', 'https://u:p@neodb.kda.local', `https://neodb.kda.local/${'a'.repeat(AUTH_POLICY_LIMITS.url - 40)}`]) {
      expect(ssoPolicySaveCheck({ mode: 'both', sso: oidc }, { NEODB_PUBLIC_URL: bad }), JSON.stringify(bad)).toBe('sso_config_incomplete');
      expect(effectiveSsoProvider(oidc, { NEODB_PUBLIC_URL: bad }), JSON.stringify(bad)).toEqual({ ok: false, missing: ['callbackUrl'] });
    }
    for (const [pub, cb] of [['https://neodb.kda.local', 'https://neodb.kda.local/api/v1/auth/sso/oidc/callback'], ['https://neodb.kda.local:443/', 'https://neodb.kda.local/api/v1/auth/sso/oidc/callback'],
      ['https://neodb.kda.local/neodb', 'https://neodb.kda.local/neodb/api/v1/auth/sso/oidc/callback']] as const) {
      expect(ssoPolicySaveCheck({ mode: 'sso', sso: oidc }, { NEODB_PUBLIC_URL: pub }), pub).toBe('ok');
      expect(effectiveSsoProvider(oidc, { NEODB_PUBLIC_URL: pub }), pub).toMatchObject({ ok: true, callbackUrl: cb });
    }
    // 저장된 IdP 주소도 같은 검사(옛 행) — 무효면 entryUrl이 모자람(OIDC 발급자를 비웠으면 대신 쓸 주소가 없어 issuer도), 유효하면 정규화 값을 쓴다
    expect(effectiveSsoProvider({ ...oidc, entryUrl: 'https://idp.kda.local\u0000' }, { NEODB_PUBLIC_URL: 'https://neodb.kda.local' })).toEqual({ ok: false, missing: ['entryUrl', 'issuer'] });
    expect(effectiveSsoProvider({ ...oidc, issuer: 'https://idp.kda.local', entryUrl: 'https://:@idp.kda.local' }, { NEODB_PUBLIC_URL: 'https://neodb.kda.local' })).toEqual({ ok: false, missing: ['entryUrl'] });
    expect(ssoPolicySaveCheck({ mode: 'both', sso: { ...oidc, entryUrl: 'https://idp.kda.local\t' } }, { NEODB_PUBLIC_URL: 'https://neodb.kda.local' })).toBe('sso_config_incomplete');
    // 접속 주소(entryUrl)는 정규화 값, 발급자는 원본 문자열(수정 4 — TP4301-R10: 발급자는 식별자라 정규화하지 않는다)
    expect(effectiveSsoProvider({ ...oidc, entryUrl: 'https://IDP.kda.local:443' }, { NEODB_PUBLIC_URL: 'https://neodb.kda.local' })).toMatchObject({ ok: true, provider: { entryUrl: 'https://idp.kda.local', issuer: 'https://IDP.kda.local:443' } });
  });
  it('수정 4 — 발급자는 원본 문자열 그대로 저장 · 비교(정규화는 접속 주소에만), 비워 두면 IdP 주소 원본(TP4301-R10)', () => {
    const pub = { NEODB_PUBLIC_URL: 'https://neodb.kda.local' };
    const oidc = { protocol: 'oidc' as const, entryUrl: 'https://idp.example.test:443/realm', issuer: null, clientId: 'neodb', spEntityId: null, certRef: null, clientSecretRef: 'env:NEODB_SSO_CLIENT_SECRET', idClaim: null };
    // 발급자를 비운 기존 설정 — 접속 주소는 정규화(:443 생략), 발급자는 원본 그대로 → IdP가 돌려주는 iss와 글자 그대로 같다
    const r = effectiveSsoProvider(oidc, pub);
    expect(r).toMatchObject({ ok: true, provider: { entryUrl: 'https://idp.example.test/realm', issuer: 'https://idp.example.test:443/realm' } });
    const iss = r.ok ? r.provider.issuer! : '';
    expect(ssoIssuerMatches(iss, 'https://idp.example.test:443/realm')).toBe(true);
    expect(ssoIssuerMatches(iss, 'https://idp.example.test/realm')).toBe(false);
    // 발급자를 적어 둔 설정 — 그대로(대문자 호스트 · 기본 포트도), 같은 iss면 통과
    for (const issuer of ['https://idp.example.test:443/realm', 'https://IDP.Example.test/realm']) {
      const e = effectiveSsoProvider({ ...oidc, issuer }, pub);
      expect(e, issuer).toMatchObject({ ok: true, provider: { entryUrl: 'https://idp.example.test/realm', issuer } });
      expect(ssoIssuerMatches(e.ok ? e.provider.issuer! : '', issuer), issuer).toBe(true);
      expect(ssoPolicySaveCheck({ mode: 'both', sso: { ...oidc, issuer } }, pub), issuer).toBe('ok');
    }
    expect(ssoIssuerMatches('https://IDP.Example.test/realm', 'https://idp.example.test/realm')).toBe(false);
    expect(ssoIssuerMatches('https://idp.example.test/realm', undefined)).toBe(false);
    // SAML 발급자(IdP entityID)도 그대로
    const saml = { protocol: 'saml' as const, entryUrl: 'https://SSO.kda.local:443/saml', issuer: 'https://SSO.kda.local:443', clientId: null, spEntityId: 'https://neodb.kda.local', certRef: 'file:/run/secrets/idp.pem', clientSecretRef: null, idClaim: null };
    expect(effectiveSsoProvider(saml, {})).toMatchObject({ ok: true, provider: { entryUrl: 'https://sso.kda.local/saml', issuer: 'https://SSO.kda.local:443' } });
    // 옛 행 · 직접 넣은 발급자도 같은 검사 — 공백 · 제어 문자 · 사용자 정보 · https 아님(OIDC)은 발급자 모자람
    for (const bad of [' https://idp.example.test/realm', 'https://idp.example.test/realm ', 'https://idp.example.test/realm\t', 'https://idp.example.test/re\u0000alm', 'https://u:p@idp.example.test/realm', 'http://idp.example.test/realm']) {
      expect(effectiveSsoProvider({ ...oidc, issuer: bad }, pub), JSON.stringify(bad)).toEqual({ ok: false, missing: ['issuer'] });
      expect(ssoPolicySaveCheck({ mode: 'sso', sso: { ...oidc, issuer: bad } }, pub), JSON.stringify(bad)).toBe('sso_config_incomplete');
    }
  });
});

describe('T-P4-301 SHA-256 두 구현이 같은 값', () => {
  it('domain sha256Hex(메일 업무 키) = rules sha256Hex(스냅샷 해시)', () => {
    for (const s of ['', 'abc', '한글 · 메일', 'D'.repeat(1000), String.fromCharCode(0xd800)]) expect(domainSha256Hex(s), s.slice(0, 10)).toBe(sha256Hex(s));
  });
});
