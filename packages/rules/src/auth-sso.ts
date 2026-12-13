import {
  AUTH_MODE_LABEL, isSecretRef, SSO_ENV_KEYS, SSO_FORBIDDEN_ID_CLAIMS, SSO_PROTOCOL_LABEL,
  type AuthMode, type AuthOptions, type PwChangeReason, type SsoFailReason, type SsoProtocol, type SsoProviderConfig,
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
export interface BreakGlassUser { id: string; status: 'active' | 'stopped' | 'locked'; roles: readonly string[]; auth: 'local' | 'sso'; hasPassword: boolean }
export type BreakGlassDeny = 'not_admin' | 'not_active' | 'sso_account' | 'no_password' | 'network';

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
/** 비상 로그인 자격(ux/14 83 · 103줄 · 설계 §13.6) — 사용 중 Admin · ID · 비밀번호 계정 · 허용 접속 경로. 거절은 모두 403 AUTH_SSO_ONLY(이유는 감사에만) */
export function breakGlassCheck(u: BreakGlassUser, nets: readonly string[], ip: string | null): { ok: true } | { ok: false; why: BreakGlassDeny } {
  if (!u.roles.includes('admin')) return { ok: false, why: 'not_admin' };
  if (u.status !== 'active') return { ok: false, why: 'not_active' };
  if (u.auth !== 'local') return { ok: false, why: 'sso_account' };
  if (!u.hasPassword) return { ok: false, why: 'no_password' };
  if (!ipAllowed(ip, nets)) return { ok: false, why: 'network' };
  return { ok: true };
}
/** 비상 로그인할 수 있는 Admin(접속 경로는 로그인 때 본다) */
export const breakGlassAdmins = (users: readonly BreakGlassUser[]): string[] => users.filter((u) => breakGlassCheck(u, [], null).ok).map((u) => u.id);
/** SSO만으로 바꿀 수 있는가(목업 settings 569줄) — 저장 트랜잭션 안에서 다시 본다(ux/14 104줄). 아니면 409 CONFLICT_STATE(no_break_glass_admin) */
export const canUseSsoOnly = (users: readonly BreakGlassUser[]): boolean => breakGlassAdmins(users).length > 0;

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
 * 연결이 없으면 연결 클레임 값(idClaim — 이메일 아님)과 로그인 ID가 같은 계정(claimUser)을 처음 한 번 연결한다 —
 * 그 계정이 같은 발급자의 다른 식별자와 이미 연결돼 있으면 거절(link_conflict — IdP 쪽 ID 재사용으로 남의 계정에 붙지 않게).
 */
export type SsoLinkDecision = { kind: 'login'; userId: string } | { kind: 'link'; userId: string } | { kind: 'fail'; reason: Extract<SsoFailReason, 'no_subject' | 'unlinked' | 'link_conflict'> };
export function ssoLinkDecision(i: { subject: string; linkedUserId: string | null; claimUser: { id: string; linkedSubject: string | null } | null }): SsoLinkDecision {
  if (!i.subject) return { kind: 'fail', reason: 'no_subject' };
  if (i.linkedUserId) return { kind: 'login', userId: i.linkedUserId };
  if (!i.claimUser) return { kind: 'fail', reason: 'unlinked' };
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
const REQUIRED: Readonly<Record<SsoProtocol, readonly FillKey[]>> = { saml: ['issuer', 'certRef'], oidc: ['clientId', 'clientSecretRef'] };
/**
 * 쓸 공급자 설정 = DB 값 + 비운 칸은 환경 변수(SSO_ENV_KEYS). 인증서 · 비밀값 파일 환경 변수는 절대 경로를 file: 참조로 바꾼다.
 * OIDC 발급자를 비우면 IdP 주소. 모자라거나 틀린 칸이 있으면 ok false(시작 · 돌아오기는 실패 원인 idp_error로 — 설정 문제는 감사 · 로그에).
 */
export function effectiveSsoProvider(cfg: SsoProviderConfig, env: Readonly<Record<string, string | undefined>>): { ok: true; provider: SsoProviderConfig } | { ok: false; missing: FillKey[] } {
  const out: SsoProviderConfig = { ...cfg };
  const bad: FillKey[] = [];
  for (const k of FILL_ORDER) {
    if (out[k] === null) {
      const raw = env[SSO_ENV_KEYS[k]]?.trim();
      if (raw) out[k] = (k === 'certRef' || k === 'clientSecretRef') && raw.startsWith('/') ? `file:${raw}` : raw;
    }
    const v = out[k];
    if (v !== null && (k === 'certRef' || k === 'clientSecretRef') && !isSecretRef(v)) bad.push(k);
    else if (v !== null && k === 'idClaim' && SSO_FORBIDDEN_ID_CLAIMS.includes(v.toLowerCase())) bad.push(k);
  }
  if (out.protocol === 'oidc' && out.issuer === null) out.issuer = out.entryUrl;
  const missing = FILL_ORDER.filter((k) => bad.includes(k) || (REQUIRED[out.protocol].includes(k) && out[k] === null));
  return missing.length ? { ok: false, missing } : { ok: true, provider: out };
}
