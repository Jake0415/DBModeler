import { describe, expect, it } from 'vitest';
import {
  apiError, AUTH_MODE_LABEL, AUTH_MODES, AUTH_POLICY_CONFLICT_TEXT, AUTH_POLICY_DEFAULTS, AUTH_POLICY_LIMITS, BREAK_GLASS_AUDIT_ACT, BREAK_GLASS_HINT,
  BREAK_GLASS_WHY_LABEL, breakGlassNotice, checkMessage, ERRORS, EXPIRY_JOB_CRONS, EXPIRY_JOBS, EXPIRY_NOTICE_DAYS, formatMessage, isSafeReturnPath, isSecretRef,
  isSsoErrorId, breakGlassOutbox, parseBreakGlassPayload, MAIL_RETRY, MAIL_STATUSES, MAIL_TOPICS, mailBizKey, NOTIFY_TOPICS, OUTBOX_TOPICS, parseAuthPolicy, parseBreakGlass, parseOrgMail, parseSmtpServer,
  pwDaysFromEnv, pwExpiredText, SESS_REV_CHANNEL, sessionKeepText, sessionWarnText, smtpSecurityFor, SSO_FAIL_BANNER, SSO_FAIL_REASONS, SSO_PROTOCOL_LABEL,
  SSO_PROTOCOLS, ssoErrorId, ssoFailPath, ssoFailReturn, PW_DAYS_ENV,
  secretRefScope, secretsDirFromEnv, secretFileInside, normalizeAbsPath, SECRET_REF_SCOPE_TEXT, AUTH_POLICY_CONFLICTS, oidcUserInfoSubOk, oidcCallbackUrl,
  ssoReturnHtml, ssoReturnTarget, SSO_START_HEADERS, SSO_RETURN_HEADERS, mailTestRef, sha256Hex, USERS_EXPIRE_WHERE, kstDate,
  isHttpsUrl, normalizeHttpsUrl, isUncOrDevicePath, mailTestBizKey, MAIL_TEST_OPERATION,
  authPolicyToStore, resolveSsoIssuer, ssoEntryUrlRaw, ssoIssuerOk, uriSyntaxOk,
} from '../src/index.js';

describe('T-P4-301 수정 5 — IdP 주소 원문 보존 · 발급자 결정 한 함수 · 발급자 URI 문법(TP4301-R10 · R11 · R12)', () => {
  const RAW = 'https://IDP.example.test:443/realm';
  const NORM = 'https://idp.example.test/realm';
  const oidc = { protocol: 'oidc', entryUrl: RAW, issuer: '', clientId: 'neodb', clientSecretRef: 'env:NEODB_SSO_CLIENT_SECRET' };
  it('파싱 결과 — entryUrl = 정규화 값(접속), entryUrlRaw = 원문(저장 · 발급자 대체). 저장 모양(authPolicyToStore)의 IdP 주소는 원문', () => {
    const r = parseAuthPolicy({ mode: 'both', sso: oidc });
    expect(r.ok && r.value.sso).toMatchObject({ entryUrl: NORM, entryUrlRaw: RAW, issuer: null });
    if (!r.ok || !r.value.sso) throw new Error('parse');
    expect(ssoEntryUrlRaw(r.value.sso)).toBe(RAW);
    const stored = authPolicyToStore(r.value);
    expect(stored).toEqual({ mode: 'both', breakGlassNets: [], sso: { protocol: 'oidc', entryUrl: RAW, issuer: null, clientId: 'neodb', spEntityId: null, certRef: null, clientSecretRef: 'env:NEODB_SSO_CLIENT_SECRET', idClaim: null } });
    expect(Object.keys(stored.sso ?? {})).not.toContain('entryUrlRaw');
    expect(ssoEntryUrlRaw(stored.sso!)).toBe(RAW);
    // 원문이 정규화 값과 같으면 entryUrlRaw를 두지 않는다(저장 모양은 같은 값)
    const same = parseAuthPolicy({ mode: 'both', sso: { ...oidc, entryUrl: NORM } });
    expect(same.ok && Object.keys(same.value.sso ?? {})).not.toContain('entryUrlRaw');
    expect(same.ok && authPolicyToStore(same.value).sso?.entryUrl).toBe(NORM);
    expect(authPolicyToStore({ mode: 'local', sso: null, breakGlassNets: ['10.0.0.0/8'] })).toEqual({ mode: 'local', sso: null, breakGlassNets: ['10.0.0.0/8'] });
  });
  it('발급자 결정(resolveSsoIssuer) — 명시 발급자 → NEODB_SSO_ISSUER → (OIDC만) IdP 주소 원문, 결과는 글자 그대로', () => {
    const stored = { protocol: 'oidc' as const, entryUrl: RAW, issuer: null };
    expect(resolveSsoIssuer(stored, {})).toEqual({ ok: true, issuer: RAW, from: 'entryUrl' });
    // 파싱 결과 모양(entryUrl 정규화 + entryUrlRaw)을 넘겨도 원문
    expect(resolveSsoIssuer({ protocol: 'oidc', entryUrl: NORM, entryUrlRaw: RAW, issuer: null }, {})).toEqual({ ok: true, issuer: RAW, from: 'entryUrl' });
    expect(resolveSsoIssuer(stored, { NEODB_SSO_ISSUER: NORM })).toEqual({ ok: true, issuer: NORM, from: 'env' });
    expect(resolveSsoIssuer({ ...stored, issuer: 'https://IDP.example.test/realm' }, { NEODB_SSO_ISSUER: 'https://other.example.test' })).toEqual({ ok: true, issuer: 'https://IDP.example.test/realm', from: 'config' });
    expect(resolveSsoIssuer(stored, { NEODB_SSO_ISSUER: '' })).toEqual({ ok: true, issuer: RAW, from: 'entryUrl' });
    // SAML은 IdP 주소로 대신하지 않는다 · 무효 IdP 주소면 대신 쓸 발급자 없음
    expect(resolveSsoIssuer({ protocol: 'saml', entryUrl: 'https://sso.kda.local/saml', issuer: null }, {})).toEqual({ ok: true, issuer: null, from: null });
    expect(resolveSsoIssuer({ ...stored, entryUrl: 'https://idp.example.test/\u0000' }, {})).toEqual({ ok: true, issuer: null, from: null });
    // 명시 발급자 · 대체 원문도 같은 검사(옛 행)
    expect(resolveSsoIssuer({ ...stored, issuer: 'http://idp.example.test/realm' }, {})).toEqual({ ok: false, issuer: 'http://idp.example.test/realm', from: 'config' });
    expect(resolveSsoIssuer({ ...stored, entryUrl: 'https://idp.example.test/realm?x=1' }, {})).toEqual({ ok: false, issuer: 'https://idp.example.test/realm?x=1', from: 'entryUrl' });
  });
  it('NEODB_SSO_ISSUER는 다듬지 않고 원문 검사 — 앞뒤 공백 · 제어 문자 · 빈칸뿐이면 거절(TP4301-R11)', () => {
    const stored = { protocol: 'oidc' as const, entryUrl: NORM, issuer: null };
    for (const bad of [` ${NORM}`, `${NORM} `, `${NORM}\n`, `\t${NORM}`, '   '])
      expect(resolveSsoIssuer(stored, { NEODB_SSO_ISSUER: bad }), JSON.stringify(bad)).toEqual({ ok: false, issuer: bad, from: 'env' });
    for (const bad of [' urn:kda:idp', 'urn:kda:idp ', 'urn:kda:idp\r'])
      expect(resolveSsoIssuer({ protocol: 'saml', entryUrl: 'https://sso.kda.local/saml', issuer: null }, { NEODB_SSO_ISSUER: bad }), JSON.stringify(bad)).toEqual({ ok: false, issuer: bad, from: 'env' });
  });
  it('발급자 — SAML은 http · urn 허용 그대로, RFC 3986 URI 문법에 어긋나면 저장 거절(TP4301-R12)', () => {
    const saml = { protocol: 'saml', entryUrl: 'https://sso.kda.local/saml' };
    for (const issuer of ['urn:kda:idp', 'http://adfs.kda.local/adfs/services/trust', 'https://SSO.kda.local:443', 'urn:oasis:names:tc:SAML:2.0:nameid-format:entity',
      'https://sso.kda.local/idp?x=1&y=%20', 'https://[2001:db8::1]/idp', 'urn:kda:a/b?c#d', 'http://adfs.kda.local:8443/adfs/services/trust']) {
      expect(uriSyntaxOk(issuer), issuer).toBe(true);
      expect(ssoIssuerOk(issuer, 'saml'), issuer).toBe(true);
      expect(parseAuthPolicy({ mode: 'both', sso: { ...saml, issuer } }), issuer).toMatchObject({ ok: true, value: { sso: { issuer } } });
    }
    for (const bad of ['urn:kda:idp|bad', 'urn:kda:{idp}', 'urn:kda:idp^1', 'urn:kda:"idp"', 'urn:kda:idp<1>', 'urn:kda:%zz', 'urn:kda:%4', 'urn:kda:idp#a#b', 'urn:kda:[idp]',
      'http://adfs.kda.local:84a3/adfs', 'http://adfs[1].kda.local/', 'urn:kda:idp`', 'https://sso.kda.local/a b', 'urn:kda:é', '1urn:kda']) {
      expect(uriSyntaxOk(bad), bad).toBe(false);
      expect(ssoIssuerOk(bad, 'saml'), bad).toBe(false);
      expect(parseAuthPolicy({ mode: 'both', sso: { ...saml, issuer: bad } }), bad).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.issuer' });
    }
    // TP4301-R14(301b) — 대괄호 호스트 = RFC 3986 §3.2.2 IP-literal(IPv6address · IPvFuture)만
    for (const issuer of ['http://[v1.a]/idp', 'http://[::1]/idp', 'http://[::]/idp', 'http://[2001:db8:0:0:0:0:0:1]:8443/idp', 'http://[::ffff:192.0.2.1]/idp', 'http://[2001:db8::]/idp', 'http://[vF.a:b!]/idp']) {
      expect(uriSyntaxOk(issuer), issuer).toBe(true);
      expect(ssoIssuerOk(issuer, 'saml'), issuer).toBe(true);
    }
    for (const bad of ['http://[abcd]/idp', 'http://[]/idp', 'http://[1:2:3:4:5:6:7:8:9]/idp', 'http://[1::2::3]/idp', 'http://[12345::1]/idp', 'http://[::1.2.3]/idp', 'http://[::256.0.0.1]/idp',
      'http://[1:2:3:4:5:6:7]/idp', 'http://[v1]/idp', 'http://[v.a]/idp', 'http://[vg.a]/idp', 'http://[::1%25eth0]/idp', 'http://[:1]/idp', 'http://[1:]/idp', 'http://[::01.2.3.4]/idp',
      // TP4301-R16(301b 수정 1) — IPv4 표기는 IPv6 주소의 마지막 32비트 자리에만(`::` 압축 구간이 IPv4 뒤에 오면 거절)
      'http://[192.0.2.1::]/idp', 'http://[1:192.0.2.1::]/idp', 'http://[192.0.2.1::1]/idp', 'http://[::192.0.2.1:1]/idp']) {
      expect(uriSyntaxOk(bad), bad).toBe(false);
      expect(ssoIssuerOk(bad, 'saml'), bad).toBe(false);
      expect(parseAuthPolicy({ mode: 'both', sso: { ...saml, issuer: bad } }), bad).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.issuer' });
    }
    // OIDC 발급자도 같은 URI 문법(https 주소 검사에 더해)
    expect(ssoIssuerOk('https://idp.example.test/realm|x', 'oidc')).toBe(false);
    expect(ssoIssuerOk(RAW, 'oidc')).toBe(true);
  });
});

describe('T-P4-301 수정 2 — 주소는 URL 파서로(TP4301-R03)', () => {
  it('OIDC 돌아오기 주소 바탕 — 포트 1 ~ 65535 · 호스트 · https · 사용자 정보 · 조각', () => {
    expect(oidcCallbackUrl('https://neodb.kda.local:8443')).toBe('https://neodb.kda.local:8443/api/v1/auth/sso/oidc/callback');
    expect(oidcCallbackUrl('https://neodb.kda.local/neodb/')).toBe('https://neodb.kda.local/neodb/api/v1/auth/sso/oidc/callback');
    for (const bad of ['https://neodb.kda.local:99999', 'https://neodb.kda.local:0', 'https://neodb.kda.local:65536', 'https://', 'https:', 'http://neodb.kda.local',
      'http:', 'https://user@neodb.kda.local', 'https://user:pw@neodb.kda.local', 'https://neodb.kda.local#x', 'https://neodb.kda.local/?a=1', 'https:///neodb.kda.local',
      'https:\\\\neodb.kda.local', 'https://neodb.kda.local:abc']) expect(oidcCallbackUrl(bad), bad).toBeNull();
  });
  it('isHttpsUrl — IdP 주소는 물음표 뒤 칸 허용, 같은 함수로 parseAuthPolicy 저장 검사', () => {
    expect(isHttpsUrl('https://sso.kda.local/saml?tenant=1', { query: true })).toBe(true);
    expect(isHttpsUrl('https://sso.kda.local/saml?tenant=1')).toBe(false);
    expect(isHttpsUrl('https://sso.kda.local:65535/x')).toBe(true);
    const body = (entryUrl: string) => ({ mode: 'both', sso: { protocol: 'saml', entryUrl } });
    expect(parseAuthPolicy(body('https://sso.kda.local/saml?tenant=1'))).toMatchObject({ ok: true });
    for (const bad of ['https://sso.kda.local:99999/saml', 'https://', 'http://sso.kda.local', 'https://u@sso.kda.local', 'https://sso.kda.local/#f'])
      expect(parseAuthPolicy(body(bad)), bad).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.entryUrl' });
  });
});

describe('T-P4-301 수정 3 — 주소 검사 하나가 원본을 보고 정규화 값을 돌려준다(TP4301-R03)', () => {
  const CTRL = ['\t', '\n', '\r', '\u0000', '\u001f', '\u007f'];
  it('normalizeHttpsUrl — 원본의 공백 · 제어 문자 · 사용자 정보 표기(빈 것 포함) 거절, 통과하면 정규화 값', () => {
    for (const c of CTRL) for (const at of ['end', 'start', 'mid'] as const) {
      const v = at === 'end' ? `https://neodb.kda.local${c}` : at === 'start' ? `${c}https://neodb.kda.local` : `https://neodb${c}.kda.local/x`;
      expect(normalizeHttpsUrl(v), JSON.stringify(v)).toBeNull();
      expect(normalizeHttpsUrl(v, { query: true }), JSON.stringify(v)).toBeNull();
    }
    for (const bad of [' https://neodb.kda.local', 'https://neodb.kda.local ', 'https://@neodb.kda.local', 'https://:@neodb.kda.local', 'https://u:p@neodb.kda.local',
      'https://u@neodb.kda.local', 'https://neodb.kda.local@evil.local', 'https://neodb.kda.local '])
      expect(normalizeHttpsUrl(bad, { query: true }), JSON.stringify(bad)).toBeNull();
    expect(normalizeHttpsUrl('https://neodb.kda.local')).toBe('https://neodb.kda.local');
    expect(normalizeHttpsUrl('https://NEODB.kda.local:443/a/./b/../c')).toBe('https://neodb.kda.local/a/c');
    expect(normalizeHttpsUrl('https://neodb.kda.local:443')).toBe('https://neodb.kda.local');
    expect(normalizeHttpsUrl('https://sso.kda.local/saml?login_hint=a@b', { query: true })).toBe('https://sso.kda.local/saml?login_hint=a@b');
    expect(isHttpsUrl('https://:@neodb.kda.local')).toBe(false);
  });
  it('OIDC 돌아오기 주소 — 원본(NEODB_PUBLIC_URL)의 끝 제어 문자 · 앞뒤 공백 · 사용자 정보면 null, 생성 결과는 정규화 값 그대로', () => {
    for (const c of CTRL) expect(oidcCallbackUrl(`https://neodb.kda.local${c}`), JSON.stringify(c)).toBeNull();
    for (const bad of [' https://neodb.kda.local', 'https://neodb.kda.local ', 'https://neodb.kda.local\n', 'https://@neodb.kda.local', 'https://:@neodb.kda.local',
      'https://u:p@neodb.kda.local', `https://neodb.kda.local/${'a'.repeat(AUTH_POLICY_LIMITS.url - 40)}`])
      expect(oidcCallbackUrl(bad), JSON.stringify(bad)).toBeNull();
    const ok: [string, string][] = [
      ['https://neodb.kda.local', 'https://neodb.kda.local/api/v1/auth/sso/oidc/callback'],
      ['https://neodb.kda.local:443', 'https://neodb.kda.local/api/v1/auth/sso/oidc/callback'],
      ['https://neodb.kda.local:8443/', 'https://neodb.kda.local:8443/api/v1/auth/sso/oidc/callback'],
      ['https://neodb.kda.local/neodb', 'https://neodb.kda.local/neodb/api/v1/auth/sso/oidc/callback'],
      ['https://neodb.kda.local/neodb//', 'https://neodb.kda.local/neodb/api/v1/auth/sso/oidc/callback'],
    ];
    // TP4301-R15(301b 수정 1) — NEODB_PUBLIC_URL 스킴은 대소문자 무시(RFC 3986 §3.1), 콜백은 정규화 값(소문자 스킴)
    ok.push(['HTTPS://neodb.kda.local', 'https://neodb.kda.local/api/v1/auth/sso/oidc/callback'], ['Https://NEODB.kda.local/neodb', 'https://neodb.kda.local/neodb/api/v1/auth/sso/oidc/callback']);
    for (const [pub, cb] of ok) {
      expect(oidcCallbackUrl(pub), pub).toBe(cb);
      expect(normalizeHttpsUrl(cb), cb).toBe(cb);
    }
    // TP4301-R15 — OIDC 발급자 대문자 스킴은 통과(원문 그대로), IdP 주소 입력(sso.entryUrl)의 대문자 스킴만 400(DB 제약 auth_policy_url_ck와 같은 규칙)
    for (const up of ['HTTPS://idp.example.test/realm', 'Https://idp.example.test/realm']) {
      expect(ssoIssuerOk(up, 'oidc'), up).toBe(true);
      expect(parseAuthPolicy({ mode: 'both', sso: { protocol: 'oidc', entryUrl: 'https://idp.example.test/realm', issuer: up } }), up).toMatchObject({ ok: true, value: { sso: { issuer: up } } });
      expect(parseAuthPolicy({ mode: 'both', sso: { protocol: 'oidc', entryUrl: up } }), up).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.entryUrl' });
    }
  });
  it('IdP 주소 — 저장 값은 정규화 값, 제어 문자 · 빈 사용자 정보는 저장 거절', () => {
    const body = (entryUrl: string) => ({ mode: 'both', sso: { protocol: 'saml', entryUrl } });
    for (const bad of ['https://sso.kda.local/saml\u0000', 'https://sso.kda.local/sa\tml', 'https://sso.kda.local/saml\t', 'https://sso.kda.local/saml\n', 'https://@sso.kda.local', 'https://:@sso.kda.local/saml'])
      expect(parseAuthPolicy(body(bad)), JSON.stringify(bad)).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.entryUrl' });
    const r = parseAuthPolicy(body('https://SSO.kda.local:443/saml'));
    expect(r.ok && r.value.sso?.entryUrl).toBe('https://sso.kda.local/saml');
  });
});

describe('T-P4-301 수정 2 — UNC · 장치 경로는 정규화 전에 거절(TP4301-R04)', () => {
  const D = '/run/secrets';
  const bs = '\\';
  const unc = [`//server/share/x`, `${bs}${bs}server${bs}share${bs}x`, `${bs}${bs}?${bs}C:${bs}secrets${bs}a`, `${bs}${bs}.${bs}C:${bs}a`, '//?/C:/a', '//./C:/a', '//run/secrets/a', `/run/secrets${bs}..${bs}..${bs}etc`];
  it('경로 판정 — UNC · 장치 · 역슬래시는 null · 폴더 밖', () => {
    for (const p of unc) {
      expect(isUncOrDevicePath(p), p).toBe(true);
      expect(normalizeAbsPath(p), p).toBeNull();
      expect(secretFileInside(p, D), p).toBe(false);
    }
    expect(isUncOrDevicePath('/run/secrets/a//b')).toBe(false);
    expect(secretFileInside('/run/secrets-evil/a', D)).toBe(false);
    expect(secretFileInside('/run/secrets/a', D)).toBe(true);
    expect(secretsDirFromEnv('//server/share')).toBe('/run/secrets');
  });
  it('SSO · SMTP 공용 참조 검사 — file://server · 형제 폴더(/secrets-evil) 거절', () => {
    for (const r of ['file://server/share/x', 'file://run/secrets/a', 'file:/run/secrets-evil/a']) expect(secretRefScope(r, D), r).toBe('outside_dir');
    for (const r of [`file:${bs}${bs}server${bs}share${bs}x`, `file:${bs}${bs}?${bs}C:${bs}a`]) expect(secretRefScope(r, D), r).toBe('format');
    const mail = { host: 'mail.kda.go.kr', port: 587, security: 'starttls', from: 'neodb@kda.go.kr', user: 'neodb' };
    for (const r of ['file://server/share/x', 'file:/run/secrets-evil/a', `file:${bs}${bs}server${bs}share${bs}x`])
      expect(parseOrgMail({ ...mail, passwordRef: r }), r).toMatchObject({ ok: false, field: 'passwordRef', code: 'VALIDATION_FORMAT' });
    const sso = (certRef: string) => ({ mode: 'both', sso: { protocol: 'saml', entryUrl: 'https://sso.kda.local/saml', certRef } });
    for (const r of ['file://server/share/x', 'file:/run/secrets-evil/a', `file:${bs}${bs}?${bs}C:${bs}a`])
      expect(parseAuthPolicy(sso(r)), r).toMatchObject({ ok: false, field: 'sso.certRef', code: 'VALIDATION_FORMAT' });
    expect(parseAuthPolicy(sso('file:/run/secrets/idp.pem'))).toMatchObject({ ok: true });
  });
});

describe('T-P4-301 수정 2 — 테스트 메일 재시도 키(TP4301-R07 · F-1383)', () => {
  it('(사용자 · operation · Idempotency-Key) — 받는 주소가 바뀐 재시도도 같은 키', () => {
    const first = mailTestBizKey('tadm', 'k-1');
    expect(first).toBe(`mail:test:${MAIL_TEST_OPERATION}:tadm:k-1`);
    expect(first).not.toContain('@');
    expect(mailTestBizKey('tadm', 'k-1')).toBe(first);
    expect(mailTestBizKey('tadm', 'k-2')).not.toBe(first);
    expect(mailTestBizKey('tadm2', 'k-1')).not.toBe(first);
    expect(mailTestBizKey('a', 'x'.repeat(250))).toMatch(/^mail:test:#[0-9a-f]{64}$/);
    expect(mailTestBizKey('a', 'x'.repeat(250))).not.toBe(mailTestBizKey('a', 'x'.repeat(251)));
  });
});

/** T-P4-301 SSO · 메일 · 만료 계약(domain) — 행 구현은 302 · 303 · 304. 여기서는 값 · 문구 · 본문 검사만 본다 */
describe('T-P4-301 인증 모드 · 정책 값', () => {
  it('[BH-login-019][BH-login-020] 인증 모드 셋과 이름이 목업 app.js 61줄 AUTH_MODE와 같다 · 프로토콜 이름은 목업 select 값', () => {
    expect([...AUTH_MODES]).toEqual(['local', 'both', 'sso']);
    expect(AUTH_MODE_LABEL).toEqual({ local: 'ID · 비밀번호', both: 'ID · 비밀번호 + SSO(선택)', sso: 'SSO만 (관리자 비상 로그인 허용)' });
    expect([...SSO_PROTOCOLS]).toEqual(['saml', 'oidc']);
    expect(SSO_PROTOCOL_LABEL).toEqual({ saml: 'SAML 2.0', oidc: 'OIDC' });
  });
  it('[BH-login-029] 기본값 = 목업 AUTH0(9자 · 90일 · 5회 · 10분 · 유휴 30분) + 만료 5분 전 알림', () => {
    expect(AUTH_POLICY_DEFAULTS).toEqual({ mode: 'local', pwMin: 9, pwDays: 90, lockFails: 5, lockMin: 10, idleMin: 30, warnMin: 5 });
    expect(Object.isFrozen(AUTH_POLICY_DEFAULTS)).toBe(true);
  });
  it('비밀번호 기한 일수는 설정값(환경 변수) — 1 ~ 365 정수만, 아니면 기본 90', () => {
    expect(PW_DAYS_ENV).toBe('NEODB_PW_DAYS');
    expect(pwDaysFromEnv(undefined)).toBe(90);
    expect(pwDaysFromEnv(' ')).toBe(90);
    expect(pwDaysFromEnv('30')).toBe(30);
    for (const bad of ['0', '366', '1.5', 'x', '-3']) expect(pwDaysFromEnv(bad), bad).toBe(90);
  });
  it('비밀값 참조 — 파일 마운트 경로(file:/…) · 환경 변수 이름(env:…)만, 값 · 상대 경로 · 상위 폴더는 거절', () => {
    for (const ok of ['file:/run/secrets/idp-cert.pem', 'file:/etc/neodb/sso/client_secret', 'env:SMTP_PASSWORD', 'env:NEODB_OIDC_SECRET']) expect(isSecretRef(ok), ok).toBe(true);
    for (const bad of ['secret123', 'file:run/secrets/x', 'file:/run/../etc/passwd', 'env:lower', 'env:', 'file:/', '-----BEGIN CERTIFICATE-----', 'file:/a b', `env:${'A'.repeat(70)}`]) expect(isSecretRef(bad), bad).toBe(false);
  });
});

describe('T-P4-301 인증 정책 본문(parseAuthPolicy)', () => {
  const sso = { protocol: 'saml', entryUrl: 'https://sso.kda.local/saml', issuer: 'https://sso.kda.local', certRef: 'file:/run/secrets/idp.pem' };
  it('ID만 모드는 SSO 칸 없이 저장 · 모르는 칸은 형식 오류', () => {
    expect(parseAuthPolicy({ mode: 'local', sso: null })).toEqual({ ok: true, value: { mode: 'local', sso: null, breakGlassNets: [] } });
    expect(parseAuthPolicy({ mode: 'local', sso: null, pw: 1 })).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
    expect(parseAuthPolicy({ mode: 'x', sso: null })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'mode' });
  });
  it('[BH-login-019] SSO를 쓰는 모드는 IdP 주소가 있어야 한다(목업 settings 568줄 문구) · https만', () => {
    expect(parseAuthPolicy({ mode: 'both', sso: null })).toEqual({ ok: false, code: 'VALIDATION_REQUIRED_INPUT', field: 'sso.entryUrl', message: 'SSO를 쓰려면 IdP 주소를 입력하세요' });
    expect(parseAuthPolicy({ mode: 'sso', sso: { protocol: 'saml', entryUrl: ' ' } })).toMatchObject({ ok: false, code: 'VALIDATION_REQUIRED_INPUT', field: 'sso.entryUrl' });
    expect(parseAuthPolicy({ mode: 'sso', sso: { protocol: 'saml', entryUrl: 'http://sso.kda.local' } })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.entryUrl' });
    expect(parseAuthPolicy({ mode: 'both', sso: { protocol: 'ldap', entryUrl: 'https://a' } })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.protocol' });
    // 수정 4(TP4301-R03 남은 몫) — 원본을 검사 함수에 넘긴다: 앞뒤 공백은 다듬지 않고 400 형식 오류
    for (const bad of [' https://sso.kda.local/saml ', ' https://sso.kda.local/saml', 'https://sso.kda.local/saml '])
      expect(parseAuthPolicy({ mode: 'both', sso: { ...sso, entryUrl: bad } }), JSON.stringify(bad)).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.entryUrl' });
    const r = parseAuthPolicy({ mode: 'both', sso: { ...sso, entryUrl: 'https://sso.kda.local/saml' } });
    expect(r).toEqual({ ok: true, value: { mode: 'both', sso: { ...sso, clientId: null, spEntityId: null, clientSecretRef: null, idClaim: null }, breakGlassNets: [] } });
  });
  it('수정 4 — 발급자는 원본 그대로 저장(정규화 · 다듬기 없음), 공백 · 제어 문자 · 사용자 정보 · https 아님(OIDC)은 400(TP4301-R10)', () => {
    const oidc = { protocol: 'oidc', entryUrl: 'https://idp.example.test:443/realm', clientId: 'neodb', clientSecretRef: 'env:NEODB_SSO_CLIENT_SECRET' };
    for (const issuer of ['https://idp.example.test:443/realm', 'https://IDP.Example.test/realm']) {
      const r = parseAuthPolicy({ mode: 'both', sso: { ...oidc, issuer } });
      expect(r.ok && r.value.sso, issuer).toMatchObject({ entryUrl: 'https://idp.example.test/realm', issuer });
    }
    for (const bad of [' https://idp.example.test/realm', 'https://idp.example.test/realm ', 'https://idp.example.test/realm\t', 'https://idp.example.test/re\u0000alm', 'https://u:p@idp.example.test/realm', 'https://@idp.example.test', 'http://idp.example.test/realm'])
      expect(parseAuthPolicy({ mode: 'both', sso: { ...oidc, issuer: bad } }), JSON.stringify(bad)).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.issuer' });
    // SAML IdP entityID는 URI 식별자(https 아닌 http · urn도 쓰인다 — ADFS 기본값 http://…/adfs/services/trust) — 그대로 저장, 공백 · 제어 문자 · 사용자 정보는 거절
    for (const issuer of ['https://SSO.kda.local:443', 'http://adfs.kda.local/adfs/services/trust', 'urn:kda:idp']) {
      const r = parseAuthPolicy({ mode: 'both', sso: { ...sso, issuer } });
      expect(r.ok && r.value.sso?.issuer, issuer).toBe(issuer);
    }
    for (const bad of [' urn:kda:idp', 'urn:kda:idp ', 'urn:kda\u0000:idp', 'https://u:p@sso.kda.local', 'not a uri'])
      expect(parseAuthPolicy({ mode: 'both', sso: { ...sso, issuer: bad } }), JSON.stringify(bad)).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.issuer' });
    // 빈 칸은 비움(환경 변수 · IdP 주소로 채움)
    for (const empty of [null, '', ' ']) {
      const r = parseAuthPolicy({ mode: 'both', sso: { ...oidc, issuer: empty } });
      expect(r.ok && r.value.sso?.issuer, JSON.stringify(empty)).toBeNull();
    }
  });
  it('[F-779] 비밀값은 참조만 — 인증서 · 클라이언트 비밀값 칸에 값을 넣으면 형식 오류(DB · 계약에 값을 두지 않는다)', () => {
    expect(parseAuthPolicy({ mode: 'both', sso: { ...sso, certRef: 'MIIC...' } })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.certRef' });
    expect(parseAuthPolicy({ mode: 'both', sso: { protocol: 'oidc', entryUrl: 'https://idp', clientId: 'neodb', clientSecretRef: 's3cr3t' } })).toMatchObject({ ok: false, field: 'sso.clientSecretRef' });
    expect(parseAuthPolicy({ mode: 'both', sso: { protocol: 'oidc', entryUrl: 'https://idp', clientId: 'neodb', clientSecretRef: 'env:NEODB_SSO_CLIENT_SECRET', idClaim: 'employee_no' } })).toMatchObject({ ok: true });
    expect(parseAuthPolicy({ mode: 'both', sso: { ...sso, extra: 1 } })).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
  });
  it('ID만 모드로 돌아가면 SSO 칸은 버린다 · 비상 로그인 허용 접속 경로는 IPv4 · CIDR만 · 상한', () => {
    expect(parseAuthPolicy({ mode: 'local', sso })).toEqual({ ok: true, value: { mode: 'local', sso: null, breakGlassNets: [] } });
    expect(parseAuthPolicy({ mode: 'sso', sso, breakGlassNets: ['10.0.0.0/8', ' 192.168.1.5 '] })).toMatchObject({ ok: true, value: { breakGlassNets: ['10.0.0.0/8', '192.168.1.5'] } });
    for (const bad of ['10.0.0.0/33', '300.1.1.1', 'any', '']) expect(parseAuthPolicy({ mode: 'sso', sso, breakGlassNets: [bad] }), bad).toMatchObject({ ok: false, field: 'breakGlassNets' });
    expect(parseAuthPolicy({ mode: 'sso', sso, breakGlassNets: Array(AUTH_POLICY_LIMITS.breakGlassNets + 1).fill('10.0.0.1') })).toMatchObject({ ok: false, field: 'breakGlassNets' });
  });
  it('SSO만 바꾸기 거절 사유 문구 = 목업 settings 569줄', () => {
    expect(AUTH_POLICY_CONFLICT_TEXT.no_break_glass_admin).toBe('SSO만 쓰려면 비상 로그인할 수 있는 관리자(ID · 비밀번호 계정, 사용 중)가 한 명 이상 있을 때만 바꿀 수 있습니다');
  });
});

describe('T-P4-301 비상 로그인 · SSO 돌아오기', () => {
  it('[BH-login-025] 사유가 비면 ‘비상 로그인 사유를 입력하세요’(목업 78줄) · 200자 상한 · id · 비밀번호는 그대로', () => {
    expect(parseBreakGlass({ id: 'tadm', password: 'x', why: '  ' })).toEqual({ ok: false, code: 'VALIDATION_REQUIRED_INPUT', field: 'why', message: '비상 로그인 사유를 입력하세요' });
    expect(formatMessage('error.validation.requiredInput', { label: BREAK_GLASS_WHY_LABEL })).toBe('비상 로그인 사유를 입력하세요');
    expect(parseBreakGlass({ id: 'tadm', password: 'p w', why: ' SSO 서버 응답 없음(11/19 09:10) ' })).toEqual({ ok: true, value: { id: 'tadm', password: 'p w', why: 'SSO 서버 응답 없음(11/19 09:10)' } });
    expect(parseBreakGlass({ id: 'tadm', password: 'x', why: 'a'.repeat(201) })).toMatchObject({ ok: false, field: 'why', code: 'VALIDATION_FORMAT' });
    expect(parseBreakGlass({ id: 'tadm', why: 'a' })).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
    expect(parseBreakGlass({ id: 'tadm', password: 'x', why: 'a', extra: 1 })).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
  });
  it('[BH-login-024][BH-login-027] 안내 · 감사 동작 이름 · 다른 Admin 공지(sys · 감사 로그 링크) = 목업 72 · 94줄', () => {
    expect(BREAK_GLASS_HINT).toBe('SSO 장애 때 지정된 관리자만 ID · 비밀번호로 로그인합니다. 사용 기록이 남고 다른 관리자에게 알림이 갑니다.');
    expect(BREAK_GLASS_AUDIT_ACT).toBe('관리자 비상 로그인');
    expect(breakGlassNotice('관리자')).toEqual({ kind: 'sys', title: '관리자 비상 로그인 — 관리자', href: '/audit' });
  });
  it('[BH-login-027] 공지는 outbox 토픽 auth.break_glass — 업무 키 = 감사 행 id(한 번만), 본문 모양 검사(알림 토픽 목록은 그대로 — worker 처리기는 303)', () => {
    expect(NOTIFY_TOPICS).not.toContain('auth.break_glass');
    expect(OUTBOX_TOPICS).toContain('auth.break_glass');
    const p = { userId: 'tadm', name: '관리자', why: 'SSO 서버 응답 없음', auditId: '123', at: '2026-12-13T00:00:00Z' };
    expect(breakGlassOutbox(p)).toEqual({ bizKey: 'break-glass:123', topic: 'auth.break_glass', payload: p });
    expect(parseBreakGlassPayload(p)).toEqual(p);
    expect(parseBreakGlassPayload({ ...p, why: '' })).toBeNull();
    expect(parseBreakGlassPayload(null)).toBeNull();
  });
  it('[BH-login-004] 실패 배너 문구 = 목업 58줄 · 오류 ID 모양 E-YYYYMMDD-XXXX', () => {
    expect(SSO_FAIL_BANNER).toBe('SSO 인증에 실패했습니다. 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요.');
    const id = ssoErrorId(new Date('2026-11-18T01:00:00Z'), 'sso1');
    expect(id).toBe('E-20261118-SSO1');
    expect(isSsoErrorId(id)).toBe(true);
    expect(ssoErrorId(new Date('2026-11-18T16:00:00Z'), 'AB12CD')).toBe('E-20261119-AB12CD'); // KST 날짜
    for (const bad of ['E-2026111-SSO1', 'E-20261118-ss', 'X-20261118-SSO1', 'E-20261118-<b>']) expect(isSsoErrorId(bad), bad).toBe(false);
    expect(() => ssoErrorId(new Date(), 'no!')).toThrow();
  });
  it('[BH-login-004][BH-login-023] 돌아오기 주소 — 중지 · 기한 만료는 그 문구, 나머지는 일반 실패 배너 + 오류 ID(원인은 감사에만)', () => {
    expect(SSO_FAIL_REASONS).toContain('replay');
    expect(ssoFailReturn('stopped')).toBe('stopped');
    expect(ssoFailReturn('account_expired')).toBe('expired');
    for (const r of SSO_FAIL_REASONS.filter((x) => x !== 'stopped' && x !== 'account_expired')) expect(ssoFailReturn(r), r).toBe('1');
    expect(ssoFailPath('signature', 'E-20261118-SSO1')).toBe('/login?fail=1&err=E-20261118-SSO1');
    expect(ssoFailPath('stopped', 'E-20261118-SSO2')).toBe('/login?fail=stopped&err=E-20261118-SSO2');
    expect(() => ssoFailPath('state', 'bad')).toThrow();
  });
  it('돌아갈 화면 주소(RelayState · returnTo)는 같은 출처 경로만 — 다른 사이트 · 스킴 · 역슬래시 · 로그인 화면은 거절', () => {
    for (const ok of ['/', '/model?area=rq#e1', '/approvals']) expect(isSafeReturnPath(ok), ok).toBe(true);
    for (const bad of ['//evil.example', 'https://evil.example', '/\\evil', 'javascript:alert(1)', '', '/login', '/login?fail=1', `/${'a'.repeat(300)}`, '/a b']) expect(isSafeReturnPath(bad), bad).toBe(false);
  });
});

describe('T-P4-301 오류 코드 · 문구', () => {
  it('[BH-login-026] AUTH_SSO_ONLY — 403 · 목업 91줄 문구', () => {
    expect(ERRORS.AUTH_SSO_ONLY).toMatchObject({ area: 'auth', status: 403, key: 'error.auth.ssoOnly' });
    expect(apiError('AUTH_SSO_ONLY').message).toBe('지금은 SSO 로그인만 허용됩니다. 비상 로그인은 관리자만 할 수 있습니다');
    expect(checkMessage('error.auth.ssoOnly')).toEqual([]);
  });
  it('[BH-login-029] SESSION_PASSWORD_EXPIRED — 403 · 실패 문구 형식(변경 전용 세션의 다른 요청)', () => {
    expect(ERRORS.SESSION_PASSWORD_EXPIRED).toMatchObject({ area: 'session', status: 403, key: 'error.session.passwordExpired' });
    expect(apiError('SESSION_PASSWORD_EXPIRED', { days: 90 }).message).toBe('요청을 처리하지 않았습니다. 비밀번호를 바꾼 지 90일이 지났습니다. 새 비밀번호를 먼저 정하세요');
    expect(checkMessage('error.session.passwordExpired')).toEqual([]);
    expect(pwExpiredText(90)).toBe('비밀번호를 바꾼 지 90일이 지났습니다. 새 비밀번호를 정하세요.');
  });
  it('[BH-_shell-061] 세션 만료 알림 · 이어 가기 문구 = 목업 app.js 3848줄 · 동작 목록', () => {
    expect(sessionWarnText(5, 25)).toBe('5분 뒤 세션이 끝납니다 — 25분 동안 입력이 없었습니다. 계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).');
    expect(sessionWarnText(0.2, 25)).toMatch(/^1분 뒤/);
    expect(sessionKeepText(25)).toBe('세션을 이어 갑니다 — 다시 25분 동안 입력이 없으면 알립니다');
  });
});

describe('T-P4-301 SMTP 설정 · 메일 outbox', () => {
  it('[F-779] SMTP 서버 칸(목업 ‘mail.kda.go.kr:587’)을 호스트 · 포트로 — 포트 없으면 587 · 보안 기본값은 포트로', () => {
    expect(parseSmtpServer('mail.kda.go.kr:587')).toEqual({ host: 'mail.kda.go.kr', port: 587 });
    expect(parseSmtpServer(' mail.kda.go.kr ')).toEqual({ host: 'mail.kda.go.kr', port: 587 });
    expect(parseSmtpServer('10.1.2.3:25')).toEqual({ host: '10.1.2.3', port: 25 });
    for (const bad of ['', 'mail:0', 'mail:70000', 'ma il:25', 'mail:x', 'http://mail']) expect(parseSmtpServer(bad), bad).toBeNull();
    expect([smtpSecurityFor(465), smtpSecurityFor(587), smtpSecurityFor(25), smtpSecurityFor(2525)]).toEqual(['tls', 'starttls', 'none', 'starttls']);
  });
  it('[F-779] 메일 설정 본문 — 발신 주소 형식 · 비밀번호는 참조만(값 거절) · 끄기 = host null', () => {
    const ok = { host: 'mail.kda.go.kr', port: 587, security: 'starttls', from: 'NeoDB@KDA.go.kr', user: 'neodb', passwordRef: 'env:SMTP_PASSWORD' };
    expect(parseOrgMail(ok)).toEqual({ ok: true, value: { ...ok, from: 'neodb@kda.go.kr' } });
    expect(parseOrgMail({ host: null })).toEqual({ ok: true, value: { host: null, port: null, security: null, from: null, user: null, passwordRef: null } });
    expect(parseOrgMail({ ...ok, passwordRef: 'hunter2' })).toMatchObject({ ok: false, field: 'passwordRef', code: 'VALIDATION_FORMAT' });
    expect(parseOrgMail({ ...ok, password: 'hunter2' })).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
    expect(parseOrgMail({ ...ok, from: 'neodb@' })).toMatchObject({ ok: false, field: 'from' });
    expect(parseOrgMail({ ...ok, from: '' })).toMatchObject({ ok: false, field: 'from', code: 'VALIDATION_REQUIRED_INPUT' });
    expect(parseOrgMail({ ...ok, port: 0 })).toMatchObject({ ok: false, field: 'port' });
    expect(parseOrgMail({ ...ok, security: 'ssl' })).toMatchObject({ ok: false, field: 'security' });
    expect(parseOrgMail({ ...ok, host: 'bad host' })).toMatchObject({ ok: false, field: 'host' });
    expect(parseOrgMail({ ...ok, user: undefined, passwordRef: undefined })).toMatchObject({ ok: true, value: { user: null, passwordRef: null } });
  });
  it('[N-07] 메일 토픽 = 결재선 · 확인 요청, 상태 · 재시도 · 업무 키(받는 사람마다 한 통)', () => {
    expect([...MAIL_TOPICS]).toEqual(['appr.line', 'admin.confirm']);
    expect([...MAIL_STATUSES]).toEqual(['queued', 'sent', 'failed']);
    expect(MAIL_RETRY).toEqual({ limit: 5, delaySec: 60, backoff: true });
    expect(mailBizKey('admin.confirm', 'AR-001', 'towner')).toBe('mail:admin.confirm:AR-001:towner');
    expect(OUTBOX_TOPICS).toContain('org.admin_request');
    expect(mailBizKey('appr.line', 'D'.repeat(300), 'u').length).toBeLessThanOrEqual(200);
  });
  it('[N-07] 긴 업무 키는 전체 참조 + 받는 사람의 SHA-256 — 앞부분 · 길이가 같은 다른 참조도 다른 키(TP4301-08)', () => {
    const a = `${'D'.repeat(250)}A`, b = `${'D'.repeat(250)}B`;
    const ka = mailBizKey('appr.line', a, 'u1');
    expect(ka).toBe(`mail:appr.line:#${sha256Hex(JSON.stringify([a, 'u1']))}`);
    expect(ka.length).toBeLessThanOrEqual(200);
    expect(mailBizKey('appr.line', b, 'u1')).not.toBe(ka);
    expect(mailBizKey('appr.line', a, 'u2')).not.toBe(ka);
    expect(mailBizKey('appr.line', a, 'u1')).toBe(ka);
    // 해시는 rules가 쓰던 것과 같은 SHA-256(표준 시험 값)
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('[F-779] 테스트 발송 업무 키 = 요청한 사람 + Idempotency-Key — 같은 키 재시도는 같은 업무 키(처음 넣은 줄 재사용, TP4301-07)', () => {
    expect(mailBizKey('test', mailTestRef('tadm', 'k-1'), 'tadm@kda.go.kr')).toBe('mail:test:tadm:k-1:tadm@kda.go.kr');
    expect(mailBizKey('test', mailTestRef('tadm', 'k-1'), 'tadm@kda.go.kr')).toBe(mailBizKey('test', mailTestRef('tadm', 'k-1'), 'tadm@kda.go.kr'));
    expect(mailBizKey('test', mailTestRef('tadm', 'k-2'), 'tadm@kda.go.kr')).not.toBe(mailBizKey('test', mailTestRef('tadm', 'k-1'), 'tadm@kda.go.kr'));
  });
});

describe('T-P4-301 비밀값 참조 범위(D-136 ③ · TP4301-04)', () => {
  it('file: 은 비밀 폴더(NEODB_SECRETS_DIR, 기본 /run/secrets) 아래 파일만 — 정규화 뒤 확인, 폴더 밖 · 폴더 자체 · 비슷한 이름 옆 폴더 거절', () => {
    expect(secretsDirFromEnv(undefined)).toBe('/run/secrets');
    expect(secretsDirFromEnv(' /etc/neodb/secrets/ ')).toBe('/etc/neodb/secrets');
    for (const bad of ['relative/dir', '/', '/..', '']) expect(secretsDirFromEnv(bad), bad).toBe('/run/secrets');
    expect(normalizeAbsPath('/run/secrets/./a//b')).toBe('/run/secrets/a/b');
    expect(normalizeAbsPath('/run/../../etc')).toBeNull();
    const D = '/run/secrets';
    expect(secretRefScope('file:/run/secrets/idp.pem', D)).toBe('ok');
    expect(secretRefScope('file:/run/secrets/sso/client_secret', D)).toBe('ok');
    expect(secretRefScope('file:/run/secrets/./idp.pem', D)).toBe('ok');
    for (const out of ['file:/etc/passwd', 'file:/run/secrets', 'file:/run/secrets2/x', 'file:/run/secretsx', 'file:/proc/self/environ']) expect(secretRefScope(out, D), out).toBe('outside_dir');
    for (const bad of ['file:/run/secrets/../../etc/shadow', 'file:/run/secrets/..', 'secret', 'file:run/secrets/a']) expect(secretRefScope(bad, D), bad).toBe('format');
    expect(secretFileInside('/run/secrets/a', D)).toBe(true);
    expect(secretFileInside('/run/secrets/../etc/a', D)).toBe(false);
  });
  it('env: 은 정해진 이름만 — NEODB_SECRET_ · NEODB_SSO_ 접두어 · SMTP_PASSWORD(다른 용도 환경 변수 DATABASE_URL 등 거절)', () => {
    for (const ok of ['env:SMTP_PASSWORD', 'env:NEODB_SECRET_SMTP', 'env:NEODB_SSO_CLIENT_SECRET']) expect(secretRefScope(ok, '/run/secrets'), ok).toBe('ok');
    for (const bad of ['env:DATABASE_URL', 'env:NEODB_SESSION_SECRET', 'env:NEODB_SECRET_', 'env:NEODB_SSO_', 'env:SMTP_PASSWORD2', 'env:PATH']) expect(secretRefScope(bad, '/run/secrets'), bad).toBe('env_name');
  });
  it('저장 본문(SSO · SMTP 같은 함수) — 범위 밖이면 400 VALIDATION_FORMAT 그 칸 · 비밀 폴더는 설정값으로 바꾼다', () => {
    const sso = { protocol: 'oidc', entryUrl: 'https://idp', clientId: 'neodb', clientSecretRef: 'env:DATABASE_URL' };
    expect(parseAuthPolicy({ mode: 'both', sso })).toEqual({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.clientSecretRef', message: SECRET_REF_SCOPE_TEXT.env_name });
    expect(parseAuthPolicy({ mode: 'both', sso: { ...sso, clientSecretRef: null, certRef: 'file:/etc/ssl/private/key.pem' } })).toEqual({ ok: false, code: 'VALIDATION_FORMAT', field: 'sso.certRef', message: SECRET_REF_SCOPE_TEXT.outside_dir });
    expect(parseAuthPolicy({ mode: 'both', sso: { ...sso, clientSecretRef: 'file:/etc/ssl/private/key.pem' } }, { secretsDir: '/etc/ssl/private' })).toMatchObject({ ok: true });
    const mail = { host: 'mail.kda.go.kr', port: 587, security: 'starttls', from: 'neodb@kda.go.kr', user: 'neodb' };
    expect(parseOrgMail({ ...mail, passwordRef: 'env:DATABASE_URL' })).toEqual({ ok: false, code: 'VALIDATION_FORMAT', field: 'passwordRef', message: SECRET_REF_SCOPE_TEXT.env_name });
    expect(parseOrgMail({ ...mail, passwordRef: 'file:/etc/shadow' })).toEqual({ ok: false, code: 'VALIDATION_FORMAT', field: 'passwordRef', message: SECRET_REF_SCOPE_TEXT.outside_dir });
    expect(parseOrgMail({ ...mail, passwordRef: 'file:/run/secrets/smtp' })).toMatchObject({ ok: true, value: { passwordRef: 'file:/run/secrets/smtp' } });
  });
});

describe('T-P4-301 SSO 돌아오기 응답 · 연결 확인(TP4301-02 · 05)', () => {
  it('[BH-login-022] 이동 쪽 HTML — 출력 직전 같은 출처 경로 재확인 · 속성 인코딩(" < > & \') · javascript: · //다른 사이트는 / 로', () => {
    expect(ssoReturnHtml('/models?a=1&b=2')).toBe('<!doctype html><meta http-equiv="refresh" content="0;url=/models?a=1&amp;b=2">');
    expect(ssoReturnHtml('/x"><script>alert(1)</script>')).toBe('<!doctype html><meta http-equiv="refresh" content="0;url=/x&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;">');
    expect(ssoReturnHtml("/a'b<c")).toBe('<!doctype html><meta http-equiv="refresh" content="0;url=/a&#39;b&lt;c">');
    for (const bad of ['javascript:alert(1)', '//evil.example/x', '/' + String.fromCharCode(92) + 'evil.example', 'https://evil.example', '/login', '', null, 42]) {
      expect(ssoReturnTarget(bad), String(bad)).toBe('/');
      expect(ssoReturnHtml(bad), String(bad)).toBe('<!doctype html><meta http-equiv="refresh" content="0;url=/">');
    }
    const fail = ssoFailPath('state', 'E-20261118-SSO1');
    expect(ssoReturnTarget(fail)).toBe(fail);
    expect(ssoReturnHtml(fail)).toBe('<!doctype html><meta http-equiv="refresh" content="0;url=/login?fail=1&amp;err=E-20261118-SSO1">');
    expect(ssoReturnTarget('/login?fail=1&err=E-20261118-SSO1&next=//evil')).toBe('/');
    expect(ssoReturnHtml('/a')).not.toContain('<script');
  });
  it('시작 · 돌아오기 응답 헤더 — 캐시 없음 · 돌아오기는 Referer 없음', () => {
    expect(SSO_START_HEADERS).toEqual({ 'Cache-Control': 'no-store' });
    expect(SSO_RETURN_HEADERS).toEqual({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  });
  it('OIDC UserInfo sub = 검증된 ID 토큰 sub(정확히 같음)만 · 실패 원인 subject_mismatch · local_account(D-136 ②)', () => {
    expect(oidcUserInfoSubOk('248289761001', '248289761001')).toBe(true);
    for (const [a, b] of [['248289761001', '248289761002'], ['s', 'S'], ['s', ' s'], ['', ''], ['s', undefined], [undefined, undefined]] as const) expect(oidcUserInfoSubOk(a, b), `${a}/${b}`).toBe(false);
    expect(SSO_FAIL_REASONS).toEqual(expect.arrayContaining(['subject_mismatch', 'local_account']));
    expect(ssoFailReturn('subject_mismatch')).toBe('1');
    expect(ssoFailReturn('local_account')).toBe('1');
  });
  it('OIDC 돌아오기 주소 = NEODB_PUBLIC_URL(https) + 콜백 경로 · 저장 거절 사유 sso_config_incomplete', () => {
    expect(oidcCallbackUrl('https://neodb.kda.local/')).toBe('https://neodb.kda.local/api/v1/auth/sso/oidc/callback');
    for (const bad of [undefined, '', 'http://neodb', 'https://', 'https://a b']) expect(oidcCallbackUrl(bad), String(bad)).toBeNull();
    expect([...AUTH_POLICY_CONFLICTS]).toEqual(['no_break_glass_admin', 'sso_config_incomplete']);
  });
});

describe('T-P4-301 만료 정기 작업 이름', () => {
  it('사용 기한 만료 날짜 비교 규칙 한 곳 — until = 쓸 수 있는 마지막 날(KST), 다시 처리 = 처리한 날(KST) ≤ until(TP4301-09)', () => {
    expect(USERS_EXPIRE_WHERE).toBe("until < $1::date and (expired_at is null or (expired_at at time zone 'Asia/Seoul')::date <= until)");
    expect(kstDate(new Date('2026-12-12T15:05:00Z'))).toBe('2026-12-13');
    expect(kstDate(new Date('2026-12-12T14:59:59Z'))).toBe('2026-12-12');
  });
  it('작업 이름 · 주기(UTC cron — 목업 ops-status 113줄: 사용 기한 만료 매일 00:05 KST · 관리 변경 확인 만료 매시 정각) · 알림 일수', () => {
    expect(EXPIRY_JOBS).toEqual({ usersExpire: 'iam.users_expire', adminRequestsExpire: 'org.admin_requests_expire', delegationsEnd: 'iam.delegations_end', expiryNotice: 'iam.expiry_notice', mailSend: 'notify.mail_send' });
    expect(EXPIRY_JOB_CRONS).toEqual({ 'iam.users_expire': '5 15 * * *', 'org.admin_requests_expire': '0 * * * *', 'iam.delegations_end': '10 15 * * *', 'iam.expiry_notice': '0 0 * * *', 'notify.mail_send': '* * * * *' });
    expect([...EXPIRY_NOTICE_DAYS]).toEqual([30, 7, 1]);
    expect(SESS_REV_CHANNEL).toBe('iam_sess_rev');
  });
});
