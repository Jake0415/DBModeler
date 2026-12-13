/**
 * 설정 › 사용자 · 역할의 인증 방식 막대(목업 settings.html 557 ~ 570줄) · 설정 › 기관의 메일 알림(SMTP — 목업 89 ~ 92줄, F-779) 판정 — T-P4-304.
 * - 인증 방식: 방식 버튼은 미리보기(아직 저장 안 됨), [인증 설정 저장] → authUpdatePolicy(If-Match rev). SSO 칸은 프로토콜 · IdP 주소만 —
 *   발급자 · 인증서 · 클라이언트 비밀값은 설치 때 정하는 참조(file: · env:)라 화면이 값을 받지 않는다(같은 프로토콜이면 지금 저장된 참조를 그대로 다시 보내고, 바꾸면 비워 서버가 채운다).
 * - 메일: ‘SMTP 서버’ 한 칸 = 호스트:포트(domain parseSmtpServer · formatSmtpServer), 보안은 포트가 그대로면 저장값, 바뀌면 포트 기본(smtpSecurityFor).
 *   계정 · 비밀번호 참조(passwordRef)는 설치 때 정한 값 그대로 — 비밀번호 값은 화면 어디에도 두지 않는다. 두 칸을 모두 비우면 메일 끄기(host null).
 */
import {
  AUTH_MODE_LABEL, AUTH_POLICY_CONFLICT_TEXT, MAIL_ADDR_RE, MAIL_LIMITS, formatSmtpServer, parseSmtpServer, smtpSecurityFor,
  type AuthMode, type AuthPolicy, type AuthPolicyConflict, type OrgMail, type OrgMailBody, type SsoProtocol,
} from '@neodb/domain';
import type { AuthPolicySave } from '../login/authSsoApi';

/* ---------- 인증 방식 막대 ---------- */
export const AUTH_SEG: ReadonlyArray<{ v: AuthMode; label: string }> = [
  { v: 'local', label: 'ID · 비밀번호' },
  { v: 'both', label: '+ SSO 선택' },
  { v: 'sso', label: 'SSO만' },
];
export const AUTH_DESC: Readonly<Record<AuthMode, string>> = {
  local: '독립 인트라넷 기본 · 계정을 이 화면에서 만듭니다',
  both: '로그인 화면에 SSO 버튼이 함께 나옵니다 · 계정은 여기서 관리',
  sso: 'SSO로만 로그인 · 장애 때는 Admin만 ID · 비밀번호로 비상 로그인',
};
export const AUTH_PROTOCOLS: ReadonlyArray<{ v: SsoProtocol; label: string }> = [
  { v: 'saml', label: 'SAML 2.0' },
  { v: 'oidc', label: 'OIDC' },
];
export const IDP_URL_PH = 'IdP 주소 (예: https://sso.kda.local)';
export const IDP_URL_EMPTY = 'SSO를 쓰려면 IdP 주소를 입력하세요';
export const AUTH_ADMIN_ONLY = 'Admin만 인증 방식을 관리할 수 있습니다';
export const authSavedText = (m: AuthMode): string => `인증 방식을 저장했습니다 — ${AUTH_MODE_LABEL[m]} · 감사 로그에 기록`;

export interface AuthDraft { mode: AuthMode; protocol: SsoProtocol; url: string }
export const authDraftOf = (p: AuthPolicy): AuthDraft => ({ mode: p.mode, protocol: p.sso?.protocol ?? 'saml', url: p.sso?.entryUrl ?? '' });

export type AuthPlan = { ok: true; body: AuthPolicySave } | { ok: false; field: 'url'; text: string };
/**
 * 저장 본문 — SSO를 쓰는 방식이면 IdP 주소 필수(목업 568줄). 같은 프로토콜이면 지금 저장된 SSO 칸(발급자 · 참조 등)을 그대로 얹고,
 * 프로토콜을 바꾸면 이전 공급자 값은 싣지 않는다 — 비운 칸은 서버가 새 프로토콜 설정(환경 변수)으로 채운다(TP4304-03, domain auth-sso FILL_ORDER)
 */
export function authPlan(p: AuthPolicy, d: AuthDraft): AuthPlan {
  const url = d.url.trim();
  if (d.mode !== 'local' && !url) return { ok: false, field: 'url', text: IDP_URL_EMPTY };
  const keep = p.sso && p.sso.protocol === d.protocol ? p.sso : {};
  const sso = d.mode === 'local' ? null : { ...keep, protocol: d.protocol, entryUrl: url };
  return { ok: true, body: { mode: d.mode, sso, breakGlassNets: [...(p.breakGlassNets ?? [])] } };
}

/** 저장 거절 문구 — 409 이유(SSO만 + 비상 관리자 없음 · SSO 설정 모자람)는 문구 표, 400은 서버 문구 */
export function authConflictText(reason: unknown, message: string): string {
  return typeof reason === 'string' && reason in AUTH_POLICY_CONFLICT_TEXT ? AUTH_POLICY_CONFLICT_TEXT[reason as AuthPolicyConflict] : message;
}

/** 오른쪽 비밀번호 정책 요약(목업 565줄) — 굵게 보일 앞부분과 나머지 */
export const authRuleParts = (p: Pick<AuthPolicy, 'pwMin' | 'pwDays' | 'lockFails' | 'lockMin'>) => ({
  strong: `${p.pwMin}자 이상`,
  rest: ` · 영문·숫자·특수문자 · ${p.pwDays}일마다 변경 · ${p.lockFails}회 틀리면 ${p.lockMin}분 잠김`,
});

/* ---------- 메일 알림(SMTP) ---------- */
export type MailDraft = Partial<{ server: string; from: string }>;
export const MAIL_FIELD_NAME = { server: 'SMTP 서버', from: '발신 주소' } as const;
export const MAIL_SERVER_BAD = 'SMTP 서버는 호스트:포트로 입력하세요(예: mail.kda.go.kr:587)';
export const MAIL_SERVER_EMPTY = 'SMTP 서버를 입력하세요';
export const MAIL_FROM_EMPTY = '발신 주소를 입력하세요';
export const MAIL_FROM_BAD = '발신 주소 형식이 맞지 않습니다';

export const mailServerOf = (m: Pick<OrgMail, 'host' | 'port'>): string => (m.host && m.port ? formatSmtpServer(m.host, m.port) : '');
export const mailView = (base: OrgMail, d: MailDraft | null) => ({ server: d?.server ?? mailServerOf(base), from: d?.from ?? base.from ?? '' });
export function mailEdit(base: OrgMail, d: MailDraft | null, patch: MailDraft): MailDraft | null {
  const saved = { server: mailServerOf(base), from: base.from ?? '' };
  const next: MailDraft = { ...(d ?? {}), ...patch };
  for (const k of ['server', 'from'] as const) if (next[k] === undefined || next[k] === saved[k]) delete next[k];
  return Object.keys(next).length ? next : null;
}

export type MailPlan = { ok: true; body: OrgMailBody } | { ok: false; field: 'server' | 'from'; text: string };
export const MAIL_OFF: OrgMailBody = Object.freeze({ host: null, port: null, security: null, from: null, user: null, passwordRef: null });
export function mailPlan(base: OrgMail, v: { server: string; from: string }): MailPlan {
  const server = v.server.trim();
  const from = v.from.trim().toLowerCase();
  if (!server && !from) return { ok: true, body: { ...MAIL_OFF } };
  if (!server) return { ok: false, field: 'server', text: MAIL_SERVER_EMPTY };
  const hp = parseSmtpServer(server);
  if (!hp) return { ok: false, field: 'server', text: MAIL_SERVER_BAD };
  if (!from) return { ok: false, field: 'from', text: MAIL_FROM_EMPTY };
  if (from.length > MAIL_LIMITS.from || !MAIL_ADDR_RE.test(from)) return { ok: false, field: 'from', text: MAIL_FROM_BAD };
  const security = base.port === hp.port && base.security ? base.security : smtpSecurityFor(hp.port);
  return { ok: true, body: { host: hp.host, port: hp.port, security, from, user: base.user, passwordRef: base.passwordRef } };
}
