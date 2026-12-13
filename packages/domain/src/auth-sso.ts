/**
 * 인증 모드 · SSO(SAML 2.0 · OIDC) · 비상 로그인 · 비밀번호 기한 · 세션 남은 시간 계약(T-P4-301).
 * 근거: 목업 login.html 58 ~ 108줄 · settings.html 557 ~ 570줄(인증 방식) · assets/app.js 58 ~ 61줄(AUTH0 · AUTH_MODE) · 3835 ~ 3852줄(세션 알림),
 * ux/14 §1 · 80 ~ 103줄(계정 상태 숨김 · 비상 로그인 통제 · SSO 검증), 설계 01 §7 209줄 · §13.6 345줄(발급자 + 불변 식별자, 비상 로그인 지정 관리자 · 접속 경로 · 경보).
 * 판정(로그인 허용 · 비상 로그인 자격 · 기한 · 남은 시간 · 계정 연결)은 @neodb/rules auth-sso.ts. 흐름 구현은 302(api) · 화면은 304.
 * **비밀값(IdP 인증서 · OIDC 클라이언트 비밀값 · SMTP 비밀번호)은 값이 아니라 참조만** 계약 · DB에 둔다(설계 225줄 — 파일 마운트, isSecretRef).
 */
import { PASSWORD_MIN_DEFAULT } from './password.js';
import type { OrgParsed } from './org.js';
import type { OutboxWrite } from './approval.js';

export const AUTH_MODES = ['local', 'both', 'sso'] as const;
export type AuthMode = (typeof AUTH_MODES)[number];
/** 목업 app.js 61줄 AUTH_MODE */
export const AUTH_MODE_LABEL: Readonly<Record<AuthMode, string>> = { local: 'ID · 비밀번호', both: 'ID · 비밀번호 + SSO(선택)', sso: 'SSO만 (관리자 비상 로그인 허용)' };

export const SSO_PROTOCOLS = ['saml', 'oidc'] as const;
export type SsoProtocol = (typeof SSO_PROTOCOLS)[number];
/** 목업 settings 563줄 select 값 · login 67줄 버튼 옆 글자 */
export const SSO_PROTOCOL_LABEL: Readonly<Record<SsoProtocol, string>> = { saml: 'SAML 2.0', oidc: 'OIDC' };

/** 목업 AUTH0(app.js 58줄) + 만료 몇 분 전에 알리는지(BH-_shell-061 — 30분 중 25분) */
export const AUTH_POLICY_DEFAULTS = Object.freeze({ mode: 'local' as AuthMode, pwMin: PASSWORD_MIN_DEFAULT, pwDays: 90, lockFails: 5, lockMin: 10, idleMin: 30, warnMin: 5 });
export const AUTH_POLICY_LIMITS = Object.freeze({ pwDays: { min: 1, max: 365 }, url: 500, issuer: 500, clientId: 200, idClaim: 64, secretRef: 300, breakGlassNets: 20 });

/** 비밀번호 기한 일수(설정값 — 개발 · 시험은 환경 변수로 당긴다, D-123 ⑥과 같은 방식) */
export const PW_DAYS_ENV = 'NEODB_PW_DAYS';
export function pwDaysFromEnv(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return AUTH_POLICY_DEFAULTS.pwDays;
  const n = Number(raw.trim());
  return Number.isInteger(n) && n >= AUTH_POLICY_LIMITS.pwDays.min && n <= AUTH_POLICY_LIMITS.pwDays.max ? n : AUTH_POLICY_DEFAULTS.pwDays;
}

/**
 * 비밀값 참조 — `file:/절대/경로`(파일 마운트, `..` 없음) 또는 `env:대문자_이름`(환경 변수). 값 자체(인증서 본문 · 비밀번호)는 거절한다.
 * 읽기는 쓰는 프로세스(api · worker)가 시작 · 사용 때 한다. 참조 문자열은 화면 · 감사에 보여도 되는 값이다(비밀이 아님).
 */
export const SECRET_REF_RE = /^(?:file:(?!.*\/\.\.(?:\/|$))\/[A-Za-z0-9._\-/]{1,299}|env:[A-Z][A-Z0-9_]{0,63})$/;
export const isSecretRef = (v: unknown): v is string => typeof v === 'string' && v.length <= AUTH_POLICY_LIMITS.secretRef && SECRET_REF_RE.test(v) && v !== 'file:/';

/**
 * SSO 공급자 설정 — 화면(목업)은 프로토콜 · IdP 주소만 받는다. 나머지(발급자 · 클라이언트 id · 우리 쪽 SP entityID · 인증서 · 비밀값 참조 · 연결 클레임)는
 * 설치 때 정하는 값이라 비워 두면 서버가 환경 변수(SSO_ENV_KEYS)를 쓴다(rules effectiveSsoProvider).
 */
export interface SsoProviderConfig {
  protocol: SsoProtocol;
  /** IdP 주소 — SAML SSO 엔드포인트(HTTP-Redirect) · OIDC 발급자(.well-known 탐색 기준). https만 */
  entryUrl: string;
  /** IdP 발급자(SAML IdP entityID · OIDC iss) — 응답의 발급자가 이것과 같아야 한다. 계정 연결 키의 앞부분 */
  issuer: string | null;
  /** OIDC client_id */
  clientId: string | null;
  /** 우리 쪽 SP entityID(SAML Audience) */
  spEntityId: string | null;
  /** SAML IdP 서명 인증서 — 참조만(file:/…) */
  certRef: string | null;
  /** OIDC 클라이언트 비밀값 — 참조만 */
  clientSecretRef: string | null;
  /** 첫 로그인 때 계정을 찾는 클레임(우리 로그인 ID와 같은 값, 예 employee_no · NameID). 비우면 SAML NameID · OIDC preferred_username. 이메일 클레임은 쓰지 않는다 */
  idClaim: string | null;
}
/** 비워 둔 칸을 채우는 환경 변수 이름(302 · 306이 쓴다) */
export const SSO_ENV_KEYS = Object.freeze({
  issuer: 'NEODB_SSO_ISSUER', clientId: 'NEODB_SSO_CLIENT_ID', spEntityId: 'NEODB_SSO_SP_ENTITY_ID', certRef: 'NEODB_SSO_IDP_CERT_FILE',
  clientSecretRef: 'NEODB_SSO_CLIENT_SECRET_FILE', idClaim: 'NEODB_SSO_ID_CLAIM',
});
/** 연결에 쓰지 않는 클레임 — 이메일은 바뀌고 재사용되므로 불변 식별자가 아니다(설계 §13.6) */
export const SSO_FORBIDDEN_ID_CLAIMS: readonly string[] = ['email', 'mail', 'upn', 'emailaddress'];

export interface AuthPolicyBody { mode: AuthMode; sso: SsoProviderConfig | null; breakGlassNets: string[] }
/** GET 응답 — 비밀번호 규칙 · 잠금 · 유휴는 지금은 설정값(목업 authbar 오른쪽 글), 화면에서 바꾸지 않는다 */
export interface AuthPolicy extends AuthPolicyBody {
  pwMin: number; pwDays: number; lockFails: number; lockMin: number; idleMin: number; warnMin: number;
  rev: number; updatedAt: string | null; updatedBy: string | null;
}
/** 로그인 화면용 공개 값(로그인 전) — 모드 · 프로토콜 이름만. IdP 주소 · 발급자는 싣지 않는다 */
export interface AuthOptions { mode: AuthMode; protocol: SsoProtocol | null; protocolLabel: string | null }

/** 인증 방식 저장 거절(409 CONFLICT_STATE detail.reason) */
export const AUTH_POLICY_CONFLICTS = ['no_break_glass_admin'] as const;
export type AuthPolicyConflict = (typeof AUTH_POLICY_CONFLICTS)[number];
export const AUTH_POLICY_CONFLICT_TEXT: Readonly<Record<AuthPolicyConflict, string>> = {
  no_break_glass_admin: 'SSO만 쓰려면 비상 로그인할 수 있는 관리자(ID · 비밀번호 계정, 사용 중)가 한 명 이상 있을 때만 바꿀 수 있습니다',
};
/** SSO 기능 상태 거절(409 CONFLICT_STATE detail.reason) — ID만 모드에서 SSO 시작 · SSO만이 아닌데 비상 로그인 */
export const SSO_STATE_CONFLICTS = ['sso_off', 'break_glass_off'] as const;
export type SsoStateConflict = (typeof SSO_STATE_CONFLICTS)[number];

type Fail = Extract<OrgParsed<never>, { ok: false }>;
const malformed: Fail = { ok: false, code: 'VALIDATION_MALFORMED', message: '요청을 처리하지 않았습니다. 요청 내용이 올바르지 않습니다. 새로고침한 뒤 다시 시도하세요' };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) => Object.keys(o).every((k) => keys.includes(k));
const fmt = (field: string, message: string): Fail => ({ ok: false, field, code: 'VALIDATION_FORMAT', message });
const httpsUrl = (v: string) => /^https:\/\/[^\s/?#]+[^\s]*$/.test(v) && v.length <= AUTH_POLICY_LIMITS.url;
/** 선택 글자 칸 — 없음 · null · 빈 글자 = null */
function opt(o: Record<string, unknown>, key: string, max: number, ok: (v: string) => boolean, field: string): OrgParsed<string | null> {
  const v = o[key];
  if (v === undefined || v === null) return { ok: true, value: null };
  if (typeof v !== 'string') return fmt(field, `${key} 형식이 맞지 않습니다`);
  const t = v.trim();
  if (!t) return { ok: true, value: null };
  if (t.length > max || !ok(t)) return fmt(field, `${key} 형식이 맞지 않습니다`);
  return { ok: true, value: t };
}

/** IPv4 주소 또는 CIDR(10.0.0.0/8) — 비상 로그인 허용 접속 경로 */
export const IPV4_CIDR_RE = /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\/(3[0-2]|[12]?\d))?$/;

/** 인증 방식 저장 본문(설정 › 사용자 authbar — PUT /auth/policy). ID만이면 SSO 칸은 버린다 */
export function parseAuthPolicy(body: unknown): OrgParsed<AuthPolicyBody> {
  if (!isObj(body) || !onlyKeys(body, ['mode', 'sso', 'breakGlassNets'])) return malformed;
  if (!(AUTH_MODES as readonly unknown[]).includes(body.mode)) return fmt('mode', '인증 방식은 ID · 비밀번호, + SSO 선택, SSO만 중 하나입니다');
  const mode = body.mode as AuthMode;
  let nets: string[] = [];
  if (body.breakGlassNets !== undefined) {
    if (!Array.isArray(body.breakGlassNets) || body.breakGlassNets.length > AUTH_POLICY_LIMITS.breakGlassNets) return fmt('breakGlassNets', `비상 로그인 허용 접속 경로는 ${AUTH_POLICY_LIMITS.breakGlassNets}개까지입니다`);
    nets = body.breakGlassNets.map((x) => (typeof x === 'string' ? x.trim() : ''));
    if (nets.some((x) => !IPV4_CIDR_RE.test(x))) return fmt('breakGlassNets', '접속 경로는 IPv4 주소 또는 CIDR(예: 10.0.0.0/8)입니다');
  }
  if (mode === 'local') return { ok: true, value: { mode, sso: null, breakGlassNets: nets } };
  const s = body.sso;
  const need: Fail = { ok: false, code: 'VALIDATION_REQUIRED_INPUT', field: 'sso.entryUrl', message: 'SSO를 쓰려면 IdP 주소를 입력하세요' };
  if (s === null || s === undefined) return need;
  if (!isObj(s) || !onlyKeys(s, ['protocol', 'entryUrl', 'issuer', 'clientId', 'spEntityId', 'certRef', 'clientSecretRef', 'idClaim'])) return malformed;
  if (!(SSO_PROTOCOLS as readonly unknown[]).includes(s.protocol)) return fmt('sso.protocol', 'SSO 프로토콜은 SAML 2.0 · OIDC 중 하나입니다');
  if (typeof s.entryUrl !== 'string') return need;
  const entryUrl = s.entryUrl.trim();
  if (!entryUrl) return need;
  if (!httpsUrl(entryUrl)) return fmt('sso.entryUrl', 'IdP 주소는 https://로 시작하는 주소입니다');
  const L = AUTH_POLICY_LIMITS;
  const issuer = opt(s, 'issuer', L.issuer, (v) => !/\s/.test(v), 'sso.issuer');
  if (!issuer.ok) return issuer;
  const clientId = opt(s, 'clientId', L.clientId, (v) => /^[!-~]+$/.test(v), 'sso.clientId');
  if (!clientId.ok) return clientId;
  const spEntityId = opt(s, 'spEntityId', L.issuer, (v) => !/\s/.test(v), 'sso.spEntityId');
  if (!spEntityId.ok) return spEntityId;
  const certRef = opt(s, 'certRef', L.secretRef, isSecretRef, 'sso.certRef');
  if (!certRef.ok) return certRef;
  const clientSecretRef = opt(s, 'clientSecretRef', L.secretRef, isSecretRef, 'sso.clientSecretRef');
  if (!clientSecretRef.ok) return clientSecretRef;
  const idClaim = opt(s, 'idClaim', L.idClaim, (v) => /^[A-Za-z][A-Za-z0-9_:.\-/]*$/.test(v) && !SSO_FORBIDDEN_ID_CLAIMS.includes(v.toLowerCase()), 'sso.idClaim');
  if (!idClaim.ok) return idClaim;
  return {
    ok: true,
    value: {
      mode, breakGlassNets: nets,
      sso: { protocol: s.protocol as SsoProtocol, entryUrl, issuer: issuer.value, clientId: clientId.value, spEntityId: spEntityId.value, certRef: certRef.value, clientSecretRef: clientSecretRef.value, idClaim: idClaim.value },
    },
  };
}

// ---- 비상 로그인(목업 login.html 72 · 78 · 91 · 94줄, ux/14 83 · 103줄)
export const BREAK_GLASS_WHY_MAX = 200;
/** 필수 입력 문구 자리표시 label — formatMessage('error.validation.requiredInput') = ‘비상 로그인 사유를 입력하세요’(목업 78줄) */
export const BREAK_GLASS_WHY_LABEL = '비상 로그인 사유';
export const BREAK_GLASS_HINT = 'SSO 장애 때 지정된 관리자만 ID · 비밀번호로 로그인합니다. 사용 기록이 남고 다른 관리자에게 알림이 갑니다.';
/** 감사 동작 이름(목업 94줄 pushAudit act) — 사유 = why */
export const BREAK_GLASS_AUDIT_ACT = '관리자 비상 로그인';
export interface BreakGlassBody { id: string; password: string; why: string }
export function parseBreakGlass(body: unknown): OrgParsed<BreakGlassBody> {
  if (!isObj(body) || !onlyKeys(body, ['id', 'password', 'why']) || typeof body.id !== 'string' || typeof body.password !== 'string' || typeof body.why !== 'string') return malformed;
  const why = body.why.trim();
  if (!why) return { ok: false, code: 'VALIDATION_REQUIRED_INPUT', field: 'why', message: '비상 로그인 사유를 입력하세요' };
  if (why.length > BREAK_GLASS_WHY_MAX) return fmt('why', `${BREAK_GLASS_WHY_MAX}자 이내로 입력하세요`);
  return { ok: true, value: { id: body.id, password: body.password, why } };
}
/**
 * outbox auth.break_glass 본문(BH-login-027) — 비상 로그인 성공 트랜잭션이 감사 행과 함께 쓴다. 받는 사람 = 그 사람 말고 사용 중인 Admin 전원.
 * 알림 토픽(NOTIFY_TOPICS)이 아니라 outbox 토픽만이다(intake.read와 같음) — worker(303)가 처리기를 더한다. 업무 키 = 감사 행 id(한 번만)
 */
export interface BreakGlassPayload {
  userId: string;
  /** 당시 이름 */
  name: string;
  why: string;
  /** 같은 트랜잭션의 감사 행 id(audit.events.id) */
  auditId: string;
  at: string;
}
export const breakGlassOutbox = (p: BreakGlassPayload): OutboxWrite => ({ bizKey: `break-glass:${p.auditId}`, topic: 'auth.break_glass', payload: { ...p } });
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
/** outbox 본문 읽기 — 모양이 틀리면 null(받는 쪽은 던져서 실패 목록으로) */
export function parseBreakGlassPayload(p: unknown): BreakGlassPayload | null {
  if (!isObj(p)) return null;
  return nonEmpty(p.userId) && nonEmpty(p.name) && nonEmpty(p.why) && nonEmpty(p.auditId) && nonEmpty(p.at) ? (p as unknown as BreakGlassPayload) : null;
}
/** 다른 Admin 전원에게 가는 공지(목업 94줄 pushNotif — k sys · audit.html) */
export const breakGlassNotice = (name: string): { kind: 'sys'; title: string; href: string } => ({ kind: 'sys', title: `관리자 비상 로그인 — ${name}`, href: '/audit' });

// ---- SSO 흐름(시작 → IdP → 돌아오기)
/** 시작 ~ 돌아오기 허용 시간(state · nonce · RelayState 행의 수명) */
export const SSO_FLOW_TTL_SEC = 600;
/** state · nonce 원문 바이트 수(base64url로 보냄, DB에는 SHA-256만) */
export const SSO_STATE_BYTES = 32;
/** 시작 응답 — 화면이 이 주소로 이동한다(SAML HTTP-Redirect · OIDC 인가 요청은 GET, SAML HTTP-POST면 fields를 담은 폼 POST) */
export interface SsoStart { protocol: SsoProtocol; method: 'GET' | 'POST'; url: string; fields: Record<string, string> | null }
/**
 * 돌아오기 실패 원인 — 감사(‘SSO 로그인 실패’)에만 남기고 화면에는 오류 ID만 보인다(원인을 드러내지 않음).
 * state · expired · replay = 흐름 행(없음 · 수명 지남 · 이미 씀), nonce · in_response_to = 요청과 응답 짝, signature · issuer · audience · assertion_expired = IdP 응답 검증,
 * no_subject = 불변 식별자 없음, unlinked = 연결된 계정 · 연결 클레임으로 찾을 계정 없음, link_conflict = 그 계정이 같은 발급자의 다른 식별자와 이미 연결됨,
 * stopped · account_expired · locked = 계정 상태, mode_off = ID만 모드로 바뀜, idp_error = IdP가 오류로 돌려보냄.
 */
export const SSO_FAIL_REASONS = [
  'mode_off', 'state', 'expired', 'replay', 'nonce', 'in_response_to', 'signature', 'issuer', 'audience', 'assertion_expired',
  'no_subject', 'unlinked', 'link_conflict', 'stopped', 'account_expired', 'locked', 'idp_error',
] as const;
export type SsoFailReason = (typeof SSO_FAIL_REASONS)[number];
/** 로그인 화면 쿼리 fail 값 — 중지 · 기한 만료는 그 문구(BH-login-023 — IdP가 본인 확인을 마친 뒤라 상태를 보여도 된다), 나머지는 실패 배너 */
export type SsoFailReturn = '1' | 'stopped' | 'expired';
export const ssoFailReturn = (r: SsoFailReason): SsoFailReturn => (r === 'stopped' ? 'stopped' : r === 'account_expired' ? 'expired' : '1');
/** 목업 58줄 배너 — 뒤에 ‘오류 ID {id}’. 내선 번호는 목업 값(기관 설정 칸은 없음 — 304가 문구 그대로 쓴다) */
export const SSO_FAIL_BANNER = 'SSO 인증에 실패했습니다. 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요.';
export const SSO_ERROR_ID_RE = /^E-\d{8}-[A-Z0-9]{4,12}$/;
export const isSsoErrorId = (v: unknown): v is string => typeof v === 'string' && SSO_ERROR_ID_RE.test(v);
/** 오류 ID(목업 E-20261118-SSO1) — 날짜는 KST, 뒤는 무작위 4 ~ 12자(대문자로). 감사 행 사유에 같은 값을 남겨 문의 때 찾는다 */
export function ssoErrorId(now: Date, rand: string): string {
  const r = rand.toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(r)) throw new Error('오류 ID 뒷부분은 영문 · 숫자 4 ~ 12자입니다');
  const kst = new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10).replaceAll('-', '');
  return `E-${kst}-${r}`;
}
/** 돌아오기 실패 때 보낼 로그인 화면 주소 */
export function ssoFailPath(r: SsoFailReason, errorId: string): string {
  if (!isSsoErrorId(errorId)) throw new Error('오류 ID 모양이 아닙니다');
  return `/login?fail=${ssoFailReturn(r)}&err=${errorId}`;
}
/** 돌아갈 화면(returnTo · RelayState) — 같은 출처 경로만(열린 리다이렉트 막기), 로그인 화면으로 다시 보내지 않는다 */
export const RETURN_PATH_MAX = 300;
export const isSafeReturnPath = (p: unknown): p is string =>
  typeof p === 'string' && p.length <= RETURN_PATH_MAX && /^\/(?![/\\])[^\s\\]*$/.test(p) && !/^\/login(?:[/?#]|$)/.test(p);

// ---- 비밀번호 기한 · 세션 남은 시간(문구 = 목업)
export const PW_CHANGE_REASONS = ['temp', 'expired'] as const;
export type PwChangeReason = (typeof PW_CHANGE_REASONS)[number];
/** 목업 login.html 96줄(BH-login-029) — days = 설정 일수 */
export const pwExpiredText = (days: number): string => `비밀번호를 바꾼 지 ${days}일이 지났습니다. 새 비밀번호를 정하세요.`;
/** 목업 app.js 3848줄(BH-_shell-061) — 남은 분은 올림, 1분 아래로 내려가지 않는다 */
export const sessionWarnText = (minutesLeft: number, idleWarnMin: number): string =>
  `${Math.max(1, Math.ceil(minutesLeft))}분 뒤 세션이 끝납니다 — ${idleWarnMin}분 동안 입력이 없었습니다. 계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).`;
export const sessionKeepText = (idleWarnMin: number): string => `세션을 이어 갑니다 — 다시 ${idleWarnMin}분 동안 입력이 없으면 알립니다`;
/** /auth/me · 로그인 응답에 더하는 세션 값(x-adds-to Me) — 화면은 입력이 없을 때 idleMin - warnMin분에 알리고 idleMin분에 만료 화면으로 */
export interface SessionTiming { idleMin: number; warnMin: number; absoluteExpiresAt: string }
