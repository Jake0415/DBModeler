/**
 * 로그인 화면 SSO · 비상 로그인 · 비밀번호 기한 판정(T-P4-304) — 목업 login.html 58 · 65 ~ 72 · 79 · 91 · 95 ~ 96줄. 화면 없이 시험한다.
 * - 인증 방식(authGetOptions)을 못 받으면 ID · 비밀번호 화면 그대로(로그인 전 공개 값 — 받지 못했다고 로그인을 막지 않는다).
 * - SSO 돌아오기 실패(?fail=1|stopped|expired&err=오류 ID): 1 = 실패 배너 + 오류 ID(모양이 맞을 때만, 글자로), stopped · expired = 그 문구(#lg-err).
 * - IdP로 보낼 주소는 https:// 만 — 계약 SsoStart.url 패턴. 아니면 보내지 않는다(열린 리다이렉트 · javascript: 막기).
 */
import { AUTH_POLICY_DEFAULTS, BREAK_GLASS_HINT, formatMessage, isSsoErrorId, pwExpiredText, type AuthOptions, type PwChangeReason, type SsoStart } from '@neodb/domain';
import { domainText, loginFailure, type Failed } from '../../session/authError';

export const LOGIN_SUB = 'ID와 비밀번호를 입력하세요.';
export const SSO_ONLY_SUB = '기관 통합 인증(SSO)으로 로그인합니다.';
export const SSO_ONLY_HELP = 'SSO에 문제가 있으면 기관 IT 지원(내선 1234)에 문의하세요.';
export const SSO_BUTTON = '사내 SSO로 로그인';
export const BREAK_BUTTON = 'SSO 장애 · 관리자 비상 로그인';
export const BREAK_WHY_LABEL = '비상 로그인 사유 *';
export const BREAK_WHY_PH = '예: SSO 서버 응답 없음(11/19 09:10)';
export const BREAK_WHY_EMPTY = '비상 로그인 사유를 입력하세요';
export const TEMP_WHY = '임시 비밀번호로 로그인했습니다. 새 비밀번호를 정해야 계속할 수 있습니다.';
/** 목업 70 · 84줄 — IdP가 본인을 확인한 뒤라 상태를 알려도 된다(domain ssoFailReturn) */
export const SSO_STOPPED = '사용이 중지된 계정입니다. 관리자에게 문의하세요';
export const SSO_ACCOUNT_EXPIRED = '사용 기한이 지난 계정입니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요';
export const SSO_START_FAILED = 'SSO 로그인을 시작하지 못했습니다. 잠시 후 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요';

export interface LoginModeView {
  /** ID · 비밀번호 폼 */
  form: boolean;
  /** ‘또는’ 구분선(겸용) */
  sep: boolean;
  /** [사내 SSO로 로그인 {프로토콜}] — primary = SSO만 */
  sso: null | { primary: boolean; label: string };
  /** [SSO 장애 · 관리자 비상 로그인] */
  breakBtn: boolean;
  /** 비상 로그인 사유 칸 */
  why: boolean;
  sub: string;
  /** 아래 도움말이 SSO 문의 문구인가(아니면 잠금 안내) */
  ssoHelp: boolean;
}

/** 인증 방식 · 비상 로그인 단계 → 화면 갈래(목업 65 ~ 68 · 72줄) */
export function loginModeView(o: AuthOptions | null, breakGlass: boolean): LoginModeView {
  const label = o?.protocolLabel ?? '';
  if (!o || o.mode === 'local') return { form: true, sep: false, sso: null, breakBtn: false, why: false, sub: LOGIN_SUB, ssoHelp: false };
  if (o.mode === 'both') return { form: true, sep: true, sso: { primary: false, label }, breakBtn: false, why: false, sub: LOGIN_SUB, ssoHelp: false };
  return { form: breakGlass, sep: false, sso: { primary: true, label }, breakBtn: !breakGlass, why: breakGlass, sub: breakGlass ? BREAK_GLASS_HINT : SSO_ONLY_SUB, ssoHelp: true };
}

/** 인증 방식 응답 모양 확인 — 모르는 값이면 ID · 비밀번호 화면(null) */
export function authOptionsOf(v: unknown): AuthOptions | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (o.mode !== 'local' && o.mode !== 'both' && o.mode !== 'sso') return null;
  const protocol = o.protocol === 'saml' || o.protocol === 'oidc' ? o.protocol : null;
  const protocolLabel = typeof o.protocolLabel === 'string' ? o.protocolLabel : null;
  return { mode: o.mode, protocol, protocolLabel };
}

/** SSO 돌아오기 실패 — 배너(오류 ID는 모양이 맞을 때만) 또는 #lg-err 문구 */
export type SsoReturn = { kind: 'banner'; errorId: string | null } | { kind: 'error'; text: string } | null;
export function ssoReturnOf(fail: string | null, err: string | null): SsoReturn {
  if (!fail) return null;
  if (fail === 'stopped') return { kind: 'error', text: SSO_STOPPED };
  if (fail === 'expired') return { kind: 'error', text: SSO_ACCOUNT_EXPIRED };
  return { kind: 'banner', errorId: isSsoErrorId(err) ? err : null };
}

/** IdP로 보낼 요청 확인 — https:// 주소 · POST면 글자 칸만. 아니면 null(보내지 않는다) */
export function idpRequestOf(v: unknown): SsoStart | null {
  if (!v || typeof v !== 'object') return null;
  const s = v as Record<string, unknown>;
  if (typeof s.url !== 'string' || !/^https:\/\/[^\s/?#]+/.test(s.url) || s.url.length > 4000) return null;
  if (s.protocol !== 'saml' && s.protocol !== 'oidc') return null;
  if (s.method === 'GET') return { protocol: s.protocol, method: 'GET', url: s.url, fields: null };
  if (s.method !== 'POST' || !s.fields || typeof s.fields !== 'object' || Array.isArray(s.fields)) return null;
  const fields: Record<string, string> = {};
  for (const [k, x] of Object.entries(s.fields as Record<string, unknown>)) {
    if (typeof x !== 'string') return null;
    fields[k] = x;
  }
  return { protocol: s.protocol, method: 'POST', url: s.url, fields };
}

/** POST 요청을 IdP로 — 폼을 DOM으로 만든다(값은 속성으로만 — HTML 문자열로 넣지 않는다) */
export function submitToIdp(doc: Document, r: SsoStart & { method: 'POST' }): HTMLFormElement {
  const f = doc.createElement('form');
  f.method = 'post';
  f.action = r.url;
  f.hidden = true;
  f.dataset.idp = '';
  for (const [k, v] of Object.entries(r.fields ?? {})) {
    const i = doc.createElement('input');
    i.type = 'hidden';
    i.name = k;
    i.value = v;
    f.appendChild(i);
  }
  doc.body.appendChild(f);
  f.submit();
  return f;
}

/** SSO 시작 실패 — 409 sso_off(그사이 ID만으로 바뀜)는 서버 문구, 그 밖은 일반 안내 */
export function ssoStartFailure(r?: Failed): string {
  if (r && r.status === 409 && r.error.code === 'CONFLICT_STATE') return r.error.message || SSO_START_FAILED;
  return SSO_START_FAILED;
}

/** 비상 로그인 실패 → #lg-err 문구 · 칸(목업 79 · 91줄). 비밀번호 확인 이후 실패는 로그인과 같은 해석 */
export type BreakGlassFailure = { text: string; field?: 'why' | 'pw' };
export function breakGlassFailure(r?: Failed): BreakGlassFailure {
  if (r?.status === 400 && r.error.field === 'why') return { text: r.error.code === 'VALIDATION_REQUIRED_INPUT' ? BREAK_WHY_EMPTY : r.error.message, field: 'why' };
  if (r?.error.code === 'AUTH_SSO_ONLY') return { text: domainText(r.error) };
  if (r?.status === 409 && r.error.code === 'CONFLICT_STATE') return { text: r.error.message };
  return loginFailure(r);
}

/** 로그인 · 비상 로그인 응답의 변경 이유(302가 더하는 칸 — 없으면 임시 비밀번호로 본다) */
export function changeReasonOf(data: unknown): { reason: PwChangeReason; days: number | null } {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const days = typeof d.pwDays === 'number' && Number.isInteger(d.pwDays) && d.pwDays > 0 ? d.pwDays : null;
  return { reason: d.pwChangeReason === 'expired' ? 'expired' : 'temp', days };
}

/** 변경 폼 위 안내(목업 96줄 — BH-login-029). 기한 일수를 모르면 기본 90일(domain AUTH_POLICY_DEFAULTS) */
export function changeWhyText(c: { reason: PwChangeReason; days: number | null }): string {
  return c.reason === 'expired' ? pwExpiredText(c.days ?? AUTH_POLICY_DEFAULTS.pwDays) : TEMP_WHY;
}

/** 문구 표 확인용 — 비상 로그인 거절 문구(목업 91줄) */
export const SSO_ONLY_TEXT = formatMessage('error.auth.ssoOnly');

/** IdP로 떠나기(GET) — 시험이 바꿔 끼울 수 있게 한 곳에 */
export const idpNav = { assign: (url: string): void => window.location.assign(url) };

/**
 * 로그인 뒤 시작 화면 주소(목업 login.html 63줄 go() — dbm-start). 안전한 from이 없을 때만 쓴다(BH-login-038 · 041).
 * 결재함 → /approvals · 최근 업무 영역 → /model?area=<그 사람이 마지막에 연 영역>(없으면 /model) · 그 밖 → 홈.
 */
export function startPath(start: 'home' | 'approvals' | 'recent', lastArea: string): string {
  if (start === 'approvals') return '/approvals';
  if (start === 'recent') return lastArea ? `/model?area=${encodeURIComponent(lastArea)}` : '/model';
  return '/';
}

/**
 * SSO 시작 때 넘길 돌아갈 화면(TP4204-01 — 목업 login.html 70줄: SSO 성공도 같은 go()). 서버는 IdP에서 돌아오면 이 주소로 보내므로
 * 시작할 때 정한다: 안전한 from이 먼저, 없으면 시작 화면 설정. 홈이면 비운다(서버 기본 ‘/’).
 * 최근 업무 영역은 IdP가 사람을 정하기 전이라 누구의 마지막 영역인지 모른다 — 홈(/?start=recent)으로 돌아와 사람을 안 뒤
 * 그 사람의 마지막 영역으로 보낸다(F-1471 — 홈 recentStartPath).
 */
export const SSO_RECENT_RETURN = '/?start=recent';
export function ssoReturnTo(back: string | null, start: 'home' | 'approvals' | 'recent'): string | null {
  if (back) return back;
  if (start === 'recent') return SSO_RECENT_RETURN;
  return start === 'home' ? null : startPath(start, '');
}
