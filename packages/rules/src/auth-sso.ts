import {
  AUTH_MODE_LABEL, AUTH_POLICY_CONFLICT_TEXT, authPolicyToStore, httpStatusOf, normalizeHttpsUrl, oidcCallbackUrl, parseAuthPolicy, resolveSsoIssuer, ssoEntryUrlRaw, SECRETS_DIR_ENV, secretRefScope, secretsDirFromEnv, SSO_ENV_KEYS, SSO_FORBIDDEN_ID_CLAIMS, SSO_PROTOCOL_LABEL, SSO_PUBLIC_URL_ENV,
  type AuthMode, type AuthOptions, type PwChangeReason, type SsoFailReason, type SsoProtocol, type SsoProviderConfig, type ParsedSsoConfig, type AuthPolicyBody, type ApiError,
} from '@neodb/domain';

/**
 * T-P4-301 인증 판정 — 인증 모드별 로그인 허용 · 비상 로그인 자격 · 비밀번호 기한 · 세션 남은 시간 · SSO 돌아오기(흐름 행 · 계정 연결).
 * 입력은 모두 인자로 받는다(DB · 시계 · 환경 없음). api(302)는 로그인 트랜잭션 안에서 읽은 값으로, 화면(304)은 /auth/me 값으로 같은 함수를 부른다.
 * 근거: 목업 login.html 65 ~ 96줄 · settings.html 568 ~ 569줄 · app.js 3835 ~ 3852줄, ux/14 80 ~ 103줄, 설계 01 §13.6.
 */

/** ID · 비밀번호 로그인 경로 판정 — 비밀번호를 먼저 확인한 뒤 부른다(ux/14 80줄: 틀리면 상태를 드러내지 않는 같은 문구). sso_only → 403 AUTH_SSO_ONLY, break_glass_off → 409 CONFLICT_STATE */
export function passwordLoginGate(mode: AuthMode, o: { breakGlass: boolean; eligible: boolean }): 'ok' | 'sso_only' | 'break_glass_off' {
  if (o.breakGlass) return mode !== 'sso' ? 'break_glass_off' : o.eligible ? 'ok' : 'sso_only';
  return mode === 'sso' ? 'sso_only' : 'ok';
}
/** SSO 시작 · 돌아오기 — ID만 모드면 sso_off(409 CONFLICT_STATE · 돌아오기는 실패 원인 mode_off) */
export const ssoGate = (mode: AuthMode): 'ok' | 'sso_off' => (mode === 'local' ? 'sso_off' : 'ok');

/** 로그인 화면 공개 값 — IdP 주소 · 발급자 같은 설정은 싣지 않는다 */
export function authOptionsOf(p: { mode: AuthMode; sso: { protocol: SsoProtocol } | null }): AuthOptions {
  const protocol = p.mode !== 'local' && p.sso ? p.sso.protocol : null;
  return { mode: p.mode, protocol, protocolLabel: protocol ? SSO_PROTOCOL_LABEL[protocol] : null };
}
/** 감사 ‘인증 방식 변경’ 사유(목업 settings 569줄) */
export const authPolicyAuditWhy = (prev: AuthMode, next: { mode: AuthMode; sso: { protocol: SsoProtocol } | null }): string =>
  `${AUTH_MODE_LABEL[prev]} → ${AUTH_MODE_LABEL[next.mode]}${next.mode !== 'local' && next.sso ? ` · ${SSO_PROTOCOL_LABEL[next.sso.protocol]}` : ''}`;

// ---- 비상 로그인
/**
 * 비상 로그인 판정에 쓰는 계정 값(D-136 ①). until = 사용 기한(쓸 수 있는 마지막 날, KST YYYY-MM-DD · 없으면 null), pwTemp = 임시 비밀번호(변경 전용 세션만 나옴),
 * lockUntil = 실패 잠금이 풀리는 때(지금보다 뒤면 잠김). status 'locked'는 관리자 잠금.
 */
export interface BreakGlassUser {
  id: string; status: 'active' | 'stopped' | 'locked'; roles: readonly string[]; auth: 'local' | 'sso'; hasPassword: boolean;
  until: string | null; pwTemp: boolean; lockUntil: Date | string | null;
}
export type BreakGlassDeny = 'not_admin' | 'stopped' | 'locked' | 'account_expired' | 'temp_password' | 'sso_account' | 'no_password' | 'network';

const ipv4 = (s: string): number | null => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  return p.every((x) => x <= 255) ? ((p[0]! << 24) | (p[1]! << 16) | (p[2]! << 8) | p[3]!) >>> 0 : null;
};
/** 접속 주소가 허용 경로(IPv4 · CIDR) 안인가 — 목록이 비면 제한 없음. IPv4-mapped IPv6(::ffff:a.b.c.d)는 IPv4로 본다 */
export function ipAllowed(ip: string | null, nets: readonly string[]): boolean {
  if (nets.length === 0) return true;
  if (!ip) return false;
  const a = ipv4(ip.replace(/^::ffff:/i, ''));
  if (a === null) return false;
  return nets.some((n) => {
    const [base, bits] = n.split('/');
    const b = ipv4(base ?? '');
    if (b === null) return false;
    const len = bits === undefined ? 32 : Number(bits);
    const mask = len === 0 ? 0 : (0xffffffff << (32 - len)) >>> 0;
    return ((a & mask) >>> 0) === ((b & mask) >>> 0);
  });
}
/**
 * 비상 로그인 자격(ux/14 83 · 103줄 · 설계 §13.6, D-136 ①) — **지정 관리자 = 인증 방식이 ID · 비밀번호(local)인 Admin**(목업 settings 569줄 판정과 같음 —
 * SSO만 모드에서 Admin 계정을 local로 남기는 것이 곧 지정). 실제로 로그인할 수 있어야 센다: 중지 · 잠김(관리자 잠금 · 실패 잠금 시간 안) · 사용 기한 지남 ·
 * 임시 비밀번호(변경 전용 세션만 나옴)는 자격 없음. 허용 접속 경로(nets)는 빈 목록 = 제한 없음(설정 — 운영 기본값은 P6, F-1375).
 * 2단계 인증은 제품에 없다(F-1375 — 사유 필수 · 감사 · 다른 Admin 경보로 대신). 거절은 모두 403 AUTH_SSO_ONLY(이유는 감사에만).
 * now = 지금, today = 오늘(KST YYYY-MM-DD — until과 비교, ssoAccountState와 같은 규칙).
 */
export function breakGlassCheck(u: BreakGlassUser, nets: readonly string[], ip: string | null, now: Date, today: string): { ok: true } | { ok: false; why: BreakGlassDeny } {
  if (!u.roles.includes('admin')) return { ok: false, why: 'not_admin' };
  if (u.status === 'stopped') return { ok: false, why: 'stopped' };
  if (u.status === 'locked' || (u.lockUntil !== null && ms(u.lockUntil) > now.getTime())) return { ok: false, why: 'locked' };
  if (u.until !== null && u.until < today) return { ok: false, why: 'account_expired' };
  if (u.auth !== 'local') return { ok: false, why: 'sso_account' };
  if (!u.hasPassword) return { ok: false, why: 'no_password' };
  if (u.pwTemp) return { ok: false, why: 'temp_password' };
  if (!ipAllowed(ip, nets)) return { ok: false, why: 'network' };
  return { ok: true };
}
/** 비상 로그인할 수 있는 Admin(접속 경로는 로그인 때 본다) */
export const breakGlassAdmins = (users: readonly BreakGlassUser[], now: Date, today: string): string[] =>
  users.filter((u) => breakGlassCheck(u, [], null, now, today).ok).map((u) => u.id);
/**
 * SSO만으로 바꿀 수 있는가(목업 settings 569줄) — 저장 트랜잭션 안에서 Admin 사용자 행을 잠그고 다시 읽어 본다(ux/14 104줄).
 * 아니면 409 CONFLICT_STATE(no_break_glass_admin). 기한 지난 · 임시 비밀번호 · 잠긴 · 중지된 Admin만 남으면 바꿀 수 없다.
 */
export const canUseSsoOnly = (users: readonly BreakGlassUser[], now: Date, today: string): boolean => breakGlassAdmins(users, now, today).length > 0;

// ---- 비밀번호 기한 · 세션
const DAY = 86400000;
const ms = (v: Date | string): number => (v instanceof Date ? v.getTime() : Date.parse(v));
/** 바꾼 지 며칠(내림) · 기한 지남(설정 일수를 넘음 — 목업 95줄). 바꾼 시각을 모르면 지남으로 보지 않는다 */
export function passwordAge(pwAt: Date | string | null, now: Date, days: number): { ageDays: number | null; expired: boolean } {
  if (pwAt === null) return { ageDays: null, expired: false };
  const d = now.getTime() - ms(pwAt);
  return { ageDays: Math.max(0, Math.floor(d / DAY)), expired: d > days * DAY };
}
/** 새 비밀번호 단계로 보낼 이유 — 임시 비밀번호가 먼저, SSO 계정은 이 시스템 비밀번호가 없다 */
export function pwChangeReason(u: { auth: 'local' | 'sso'; pwTemp: boolean; pwAt: Date | string | null }, now: Date, days: number): PwChangeReason | null {
  if (u.auth === 'sso') return null;
  if (u.pwTemp) return 'temp';
  return passwordAge(u.pwAt, now, days).expired ? 'expired' : null;
}
/** 세션이 끝나는 때 = min(마지막 요청 + 유휴, 절대 만료). warn = 끝나기 warnMin분 안 */
export function sessionRemaining(s: { lastSeen: Date | string; expiresAt: Date | string }, now: Date, idleMin: number, warnMin: number): { endsAt: string; remainMs: number; warn: boolean; ended: boolean } {
  const end = Math.min(ms(s.lastSeen) + idleMin * 60000, ms(s.expiresAt));
  const remainMs = Math.max(0, end - now.getTime());
  const ended = remainMs <= 0;
  return { endsAt: new Date(end).toISOString(), remainMs, warn: !ended && remainMs <= warnMin * 60000, ended };
}

// ---- SSO 돌아오기
/**
 * 흐름 행(iam.sso_flows — state의 SHA-256로 찾음) 확인. bindHash = 시작한 브라우저의 흐름 쿠키 해시(로그인 CSRF 막기).
 * ok면 같은 트랜잭션에서 consumed_at을 채운다(한 번만 — 동시 두 요청은 행 잠금 · 조건부 갱신으로 하나만).
 */
export function ssoFlowCheck(flow: { expiresAt: Date | string; consumedAt: Date | string | null; bindHash: string } | null, now: Date, bindHash: string | null): 'ok' | Extract<SsoFailReason, 'state' | 'expired' | 'replay'> {
  if (!flow || !bindHash || flow.bindHash !== bindHash) return 'state';
  if (flow.consumedAt !== null) return 'replay';
  if (ms(flow.expiresAt) <= now.getTime()) return 'expired';
  return 'ok';
}
/**
 * 계정 연결(설계 §13.6 — 발급자 + 불변 식별자). linkedUserId = iam.sso_links(issuer, subject)로 찾은 계정.
 * 연결이 없으면 연결 클레임 값(idClaim — 이메일 아님)과 로그인 ID가 같은 계정(claimUser)을 처음 한 번 연결한다 — **그 계정의 인증 방식이 SSO일 때만**(D-136 ②:
 * 관리자가 SSO용으로 만든 계정. 클레임은 IdP 쪽에서 바뀌고 재할당될 수 있으므로 local · 비밀번호 계정에 자동으로 붙이지 않는다 → local_account).
 * local 계정은 관리자가 연결 행(iam.sso_links (issuer, subject) — 미리 넣은 연결 키)을 넣어 둔 경우만 linkedUserId로 들어온다.
 * 그 계정이 같은 발급자의 다른 식별자와 이미 연결돼 있으면 거절(link_conflict — IdP 쪽 ID 재사용으로 남의 계정에 붙지 않게).
 */
export type SsoLinkDecision =
  | { kind: 'login'; userId: string } | { kind: 'link'; userId: string }
  | { kind: 'fail'; reason: Extract<SsoFailReason, 'no_subject' | 'unlinked' | 'local_account' | 'link_conflict'> };
export function ssoLinkDecision(i: { subject: string; linkedUserId: string | null; claimUser: { id: string; auth: 'local' | 'sso'; linkedSubject: string | null } | null }): SsoLinkDecision {
  if (!i.subject) return { kind: 'fail', reason: 'no_subject' };
  if (i.linkedUserId) return { kind: 'login', userId: i.linkedUserId };
  if (!i.claimUser) return { kind: 'fail', reason: 'unlinked' };
  if (i.claimUser.auth !== 'sso') return { kind: 'fail', reason: 'local_account' };
  if (i.claimUser.linkedSubject !== null && i.claimUser.linkedSubject !== i.subject) return { kind: 'fail', reason: 'link_conflict' };
  return { kind: 'link', userId: i.claimUser.id };
}
/** IdP가 확인한 계정의 상태 — 중지 · 사용 기한 지남만 거절. 로컬 비밀번호 잠금은 SSO 로그인을 막지 않는다(목업 69줄 ‘로컬 잠금은 그대로’) */
export function ssoAccountState(u: { status: 'active' | 'stopped' | 'locked'; until: string | null }, today: string): Extract<SsoFailReason, 'stopped' | 'account_expired'> | null {
  if (u.status === 'stopped') return 'stopped';
  if (u.until !== null && u.until < today) return 'account_expired';
  return null;
}

/** 공급자 설정 칸 중 비울 수 있는 것(환경 변수로 채움) */
type FillKey = keyof typeof SSO_ENV_KEYS;
const FILL_ORDER: readonly FillKey[] = ['issuer', 'clientId', 'spEntityId', 'certRef', 'clientSecretRef', 'idClaim'];
/** 프로토콜마다 있어야 하는 칸(TP4301-03) — SAML: 발급자 · 인증서 참조 · SP entityID(Audience 검증), OIDC: 발급자(비우면 IdP 주소) · 클라이언트 ID · 비밀값 참조. IdP 주소는 본문 필수 */
const REQUIRED: Readonly<Record<SsoProtocol, readonly FillKey[]>> = { saml: ['issuer', 'spEntityId', 'certRef'], oidc: ['issuer', 'clientId', 'clientSecretRef'] };
export type SsoConfigMissing = 'entryUrl' | FillKey | 'callbackUrl';
/**
 * 쓸 공급자 설정 = DB 값 + 비운 칸은 환경 변수(SSO_ENV_KEYS). 인증서 · 비밀값 파일 환경 변수는 절대 경로를 file: 참조로 바꾼다.
 * 비밀값 참조는 범위 안이어야 한다(domain secretRefScope — 비밀 폴더 NEODB_SECRETS_DIR 아래 파일 · 정해진 환경 변수 이름, D-136 ③).
 * OIDC 발급자를 비우면 IdP 주소 원본 문자열(발급자는 정규화하지 않는다 — TP4301-R10), 돌아오기 주소(redirect_uri) = NEODB_PUBLIC_URL + 콜백 경로(domain oidcCallbackUrl) — 없으면 callbackUrl이 모자람.
 * 모자라거나 틀린 칸이 있으면 ok false — 저장(PUT /auth/policy)은 409 sso_config_incomplete(ssoPolicySaveCheck), 시작 · 돌아오기는 500 · idp_error(설정 문제는 로그에).
 */
export function effectiveSsoProvider(
  cfg: ParsedSsoConfig, env: Readonly<Record<string, string | undefined>>,
): { ok: true; provider: SsoProviderConfig; callbackUrl: string | null } | { ok: false; missing: SsoConfigMissing[] } {
  // 저장 · 읽은 행(entryUrl = 원문)과 파싱 결과(entryUrl 정규화 + entryUrlRaw 원문) 모두 받는다. 공급자 값에는 entryUrlRaw를 싣지 않는다(수정 5)
  const { protocol, entryUrl: cfgEntryUrl, issuer, clientId, spEntityId, certRef, clientSecretRef, idClaim } = cfg;
  const out: SsoProviderConfig = { protocol, entryUrl: cfgEntryUrl, issuer, clientId, spEntityId, certRef, clientSecretRef, idClaim };
  const bad: FillKey[] = [];
  const dir = secretsDirFromEnv(env[SECRETS_DIR_ENV]);
  for (const k of FILL_ORDER) {
    // 발급자는 아래 resolveSsoIssuer 한 곳에서 정한다(환경 변수도 다듬지 않고 원문 검사 — TP4301-R11 수정 5)
    if (k === 'issuer') continue;
    if (out[k] === null) {
      const raw = env[SSO_ENV_KEYS[k]]?.trim();
      if (raw) out[k] = (k === 'certRef' || k === 'clientSecretRef') && raw.startsWith('/') ? `file:${raw}` : raw;
    }
    const v = out[k];
    if (v !== null && (k === 'certRef' || k === 'clientSecretRef') && secretRefScope(v, dir) !== 'ok') bad.push(k);
    else if (v !== null && k === 'idClaim' && SSO_FORBIDDEN_ID_CLAIMS.includes(v.toLowerCase())) bad.push(k);
  }
  // IdP 주소(접속하는 주소)는 저장 검사와 같은 함수(domain normalizeHttpsUrl)로 다시 보고 정규화 값만 쓴다(TP4301-R03 수정 3 — 옛 행 · 직접 넣은 값)
  // 접속 주소는 원문(ssoEntryUrlRaw)을 그때마다 정규화한 값(수정 5 — 저장 값은 원문)
  const entryUrl = normalizeHttpsUrl(ssoEntryUrlRaw(cfg), { query: true });
  if (entryUrl !== null) out.entryUrl = entryUrl;
  // 발급자는 식별자 — 정규화 값을 쓰지 않는다(TP4301-R10). 결정 순서 · 검사는 domain resolveSsoIssuer 한 곳(명시 → NEODB_SSO_ISSUER → OIDC면 IdP 주소 원문)
  const iss = resolveSsoIssuer(cfg, env);
  out.issuer = iss.issuer;
  if (!iss.ok) bad.push('issuer');
  const missing: SsoConfigMissing[] = [...(entryUrl === null ? (['entryUrl'] as const) : []), ...FILL_ORDER.filter((k) => bad.includes(k) || (REQUIRED[out.protocol].includes(k) && out[k] === null))];
  const callbackUrl = out.protocol === 'oidc' ? oidcCallbackUrl(env[SSO_PUBLIC_URL_ENV]) : null;
  if (out.protocol === 'oidc' && callbackUrl === null) missing.push('callbackUrl');
  return missing.length ? { ok: false, missing } : { ok: true, provider: out, callbackUrl };
}
/**
 * 응답의 발급자 확인(OIDC iss · SAML Issuer, 설계 05 계약 348줄) — 설정의 발급자(effectiveSsoProvider provider.issuer — 원본 문자열)와 **글자 그대로** 같아야 한다.
 * 대소문자 · 기본 포트 · 끝 / 를 맞추지 않는다(TP4301-R10 수정 4 — OIDC Core 3.1.3.7: iss는 발급자 식별자와 정확히 같아야 함).
 */
export const ssoIssuerMatches = (expected: string, got: unknown): boolean => typeof got === 'string' && got.length > 0 && got === expected;
/**
 * 인증 방식 저장 때 설정 완전성(TP4301-03) — SSO를 쓰는 모드(both · sso)로 저장하려면 저장할 공급자 설정 + 환경 변수로 effectiveSsoProvider가 ok여야 한다.
 * 아니면 아무것도 바꾸지 않고 409 CONFLICT_STATE(detail.reason sso_config_incomplete). ID만(local)은 보지 않는다(로그인할 수 없는 SSO를 켜지 않게).
 */
export function ssoPolicySaveCheck(body: { mode: AuthMode; sso: ParsedSsoConfig | null }, env: Readonly<Record<string, string | undefined>>): 'ok' | 'sso_config_incomplete' {
  if (body.mode === 'local') return 'ok';
  return body.sso && effectiveSsoProvider(body.sso, env).ok ? 'ok' : 'sso_config_incomplete';
}
/** 저장 계획 결과 — ok면 저장할 값(store: IdP 주소 칸 = 원문), 아니면 HTTP 상태와 오류 본문(설계 §6 ApiError) */
export type AuthPolicySavePlan =
  | { ok: true; status: 200; store: AuthPolicyBody }
  | { ok: false; status: number; error: ApiError };
/**
 * 인증 방식 저장(PUT /auth/policy) 본문 단계 한 곳(수정 5, TP4301-R03 · R10) — api(302)는 이 결과대로 응답하고, ok일 때만 store를 iam.auth_policy에 쓴다.
 * ① 본문 검사(domain parseAuthPolicy — 비밀 참조 범위는 환경의 비밀 폴더 NEODB_SECRETS_DIR) 실패 → 그 코드의 상태(400) + 오류 칸(field). 앞뒤 공백 IdP 주소 = 400 VALIDATION_FORMAT sso.entryUrl.
 * ② 저장 모양(authPolicyToStore — IdP 주소 원문)으로 설정 완전성(ssoPolicySaveCheck) → 모자라면 409 CONFLICT_STATE detail.reason sso_config_incomplete.
 * 비상 로그인 관리자(409 no_break_glass_admin · canUseSsoOnly) · rev(If-Match)는 DB를 읽어야 하므로 api가 저장 트랜잭션 안에서 본다.
 */
export function authPolicySavePlan(body: unknown, env: Readonly<Record<string, string | undefined>>): AuthPolicySavePlan {
  const p = parseAuthPolicy(body, { secretsDir: secretsDirFromEnv(env[SECRETS_DIR_ENV]) });
  if (!p.ok) return { ok: false, status: httpStatusOf(p.code), error: { code: p.code, message: p.message, ...(p.field !== undefined ? { field: p.field } : {}) } };
  const store = authPolicyToStore(p.value);
  if (ssoPolicySaveCheck(store, env) !== 'ok') {
    return { ok: false, status: httpStatusOf('CONFLICT_STATE'), error: { code: 'CONFLICT_STATE', message: AUTH_POLICY_CONFLICT_TEXT.sso_config_incomplete, detail: { reason: 'sso_config_incomplete' } } };
  }
  return { ok: true, status: 200, store };
}
