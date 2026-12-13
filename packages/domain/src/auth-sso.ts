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
 * 비밀값 참조 범위(D-136 ③ · TP4301-04) — 형식(isSecretRef)만으로는 프로세스가 읽을 수 있는 아무 파일 · 환경 변수를 가리킬 수 있다. 그래서
 * `file:`은 설치 때 정한 비밀 폴더(환경 변수 NEODB_SECRETS_DIR, 기본 /run/secrets) **아래 파일만**(경로 정규화 뒤 확인 — `..` · 폴더 밖 · 폴더 자체 거절),
 * `env:`은 정해진 이름만(NEODB_SECRET_ · NEODB_SSO_로 시작 또는 SMTP_PASSWORD). SSO(인증서 · 클라이언트 비밀값) · SMTP(비밀번호)가 같은 함수를 쓴다.
 * 저장(parseAuthPolicy · parseOrgMail) · 환경 변수로 채움(rules effectiveSsoProvider) · 읽기 직전(api · worker) 모두 이것으로 본다.
 * 바로가기(심볼릭 링크)는 순수 함수가 풀 수 없다 — 읽는 쪽이 실제 경로(fs.realpath)를 구한 뒤 secretFileInside로 다시 확인하고, 밖이면 읽지 않는다.
 */
export const SECRETS_DIR_ENV = 'NEODB_SECRETS_DIR';
export const SECRETS_DIR_DEFAULT = '/run/secrets';
export const SECRET_ENV_PREFIXES: readonly string[] = Object.freeze(['NEODB_SECRET_', 'NEODB_SSO_']);
export const SECRET_ENV_NAMES: readonly string[] = Object.freeze(['SMTP_PASSWORD']);
/**
 * UNC · 장치 경로(TP4301-R04) — 정규화 **전에** 거절한다: `//server/share`(정규화가 `//`를 `/`로 접어 폴더 안 경로처럼 보이게 된다) · `\\server\share`(UNC),
 * `\\?\C:\…` · `\\.\…`(장치 경로 — `//?/` · `//./`도 `//`로 걸린다), 그리고 역슬래시가 든 경로 전부(POSIX 정규화가 구분자로 보지 않아 `..` 검사를 비껴갈 수 있다).
 */
export function isUncOrDevicePath(p: string): boolean {
  return p.startsWith('//') || p.includes('\\');
}
/** POSIX 절대 경로 정규화(`.` · 빈 칸 · `..` 풀기) — 루트 위로 올라가거나 절대 경로가 아니거나 UNC · 장치 경로 · 역슬래시면 null */
export function normalizeAbsPath(p: string): string | null {
  if (isUncOrDevicePath(p) || !p.startsWith('/')) return null;
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (!out.length) return null;
      out.pop();
    } else out.push(seg);
  }
  return `/${out.join('/')}`;
}
/** 비밀 폴더 설정값 — 비었거나 절대 경로가 아니거나 루트면 기본값 */
export function secretsDirFromEnv(raw: string | undefined): string {
  const n = raw?.trim() ? normalizeAbsPath(raw.trim()) : null;
  return n && n !== '/' ? n : SECRETS_DIR_DEFAULT;
}
/** 정규화한 경로가 비밀 폴더 아래 파일인가(폴더 자체 · 이름이 비슷한 옆 폴더(/run/secrets2)는 아님) */
export function secretFileInside(path: string, secretsDir: string): boolean {
  const p = normalizeAbsPath(path);
  const d = normalizeAbsPath(secretsDir);
  return !!p && !!d && d !== '/' && p !== d && p.startsWith(`${d}/`);
}
export const secretEnvAllowed = (name: string): boolean => SECRET_ENV_NAMES.includes(name) || SECRET_ENV_PREFIXES.some((x) => name.startsWith(x) && name.length > x.length);
export type SecretRefScope = 'ok' | 'format' | 'outside_dir' | 'env_name';
/** 참조 범위 판정 — format = 참조 모양 아님(값 · 상대 경로), outside_dir = 비밀 폴더 밖 파일, env_name = 정해지지 않은 환경 변수 */
export function secretRefScope(ref: unknown, secretsDir: string): SecretRefScope {
  if (!isSecretRef(ref)) return 'format';
  if (ref.startsWith('env:')) return secretEnvAllowed(ref.slice(4)) ? 'ok' : 'env_name';
  return secretFileInside(ref.slice(5), secretsDir) ? 'ok' : 'outside_dir';
}
export const SECRET_REF_SCOPE_TEXT: Readonly<Record<Exclude<SecretRefScope, 'ok'>, string>> = {
  format: '비밀값은 값이 아니라 참조(file:/… 또는 env:…)로 넣으세요',
  outside_dir: '비밀값 파일은 설치 때 정한 비밀 폴더 아래 파일만 쓸 수 있습니다',
  env_name: '환경 변수 참조는 NEODB_SECRET_ · NEODB_SSO_로 시작하는 이름이나 SMTP_PASSWORD만 쓸 수 있습니다',
};
/** 저장 본문 공통 검사 — 범위 밖이면 그 문구로 400 VALIDATION_FORMAT */
export interface SecretScopeOpts { secretsDir?: string }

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
  /** 우리 쪽 SP entityID(SAML Audience) — SAML이면 필수(DB 값 또는 NEODB_SSO_SP_ENTITY_ID, TP4301-03 — 없으면 Audience를 검증할 수 없다) */
  spEntityId: string | null;
  /** SAML IdP 서명 인증서 — 참조만(file:/…) */
  certRef: string | null;
  /** OIDC 클라이언트 비밀값 — 참조만 */
  clientSecretRef: string | null;
  /** 첫 로그인 때 계정을 찾는 클레임(우리 로그인 ID와 같은 값, 예 employee_no · NameID). 비우면 SAML NameID · OIDC preferred_username. 이메일 클레임은 쓰지 않는다 */
  idClaim: string | null;
}
/** 비워 둔 칸을 채우는 환경 변수 이름(302 · 306이 쓴다) */
/** 우리 서비스의 바깥 주소(https://neodb.기관 — 끝 / 없음). OIDC 돌아오기 주소(redirect_uri) = 이것 + SSO_OIDC_CALLBACK_PATH. 없으면 OIDC 설정이 모자란 것(TP4301-03) */
export const SSO_PUBLIC_URL_ENV = 'NEODB_PUBLIC_URL';
export const SSO_OIDC_CALLBACK_PATH = '/api/v1/auth/sso/oidc/callback';
/**
 * https 주소 검사(TP4301-R03, 수정 3에서 normalizeHttpsUrl 하나로 합침) — 정규식이 아니라 URL 파서(new URL)로 본다: https · 호스트 있음 · 포트 1 ~ 65535(파서가 65535 초과는 거절, 0은 여기서 거절) ·
 * 사용자 정보(user:pass@) 없음 · 조각(#) 없음 · 공백 · 역슬래시 없음 · `https://` 바로 뒤가 호스트(`https:///a` 같은 관대한 해석 거절).
 * query = 물음표 뒤 칸 허용(IdP 주소는 허용, 우리 서비스 바깥 주소는 아님). SSO IdP 주소(parseAuthPolicy) · OIDC 돌아오기 주소 바탕(NEODB_PUBLIC_URL)이 같이 쓴다.
 */
/** WHATWG URL 파서 — 브라우저 · Node 모두 전역에 있다. domain은 lib ES2023만 쓰므로(dom · node 타입 없음) 쓰는 칸만 이 모듈 안에서 타입으로 선언한다 */
interface ParsedUrl { href: string; protocol: string; hostname: string; port: string; username: string; password: string; hash: string; search: string; pathname: string }
declare const URL: new (input: string) => ParsedUrl;
/** 원본 문자열에서 거절하는 글자(수정 3 — new URL은 앞뒤 제어 문자 · 공백을 조용히 지우므로 파서에 넘기기 전에 본다): 공백류 · 제어 문자 U+0000 ~ U+001F · U+007F · 역슬래시 · # */
const urlRawBad = (v: string): boolean => {
  for (let i = 0; i < v.length; i++) {
    const c = v.charCodeAt(i);
    if (c <= 0x1f || c === 0x7f) return true;
  }
  return /[\s\\#]/.test(v);
};
/**
 * https 주소 검사 하나(TP4301-R03 수정 3) — **원본 문자열**을 먼저 보고(공백 · 제어 문자 · 역슬래시 · 조각 · 사용자 정보 표기 `@` — 빈 사용자 정보 `https://@h` · `https://:@h` 포함),
 * URL 파서로 확인한 뒤 **정규화한 주소**를 돌려준다(아니면 null). 저장 검사 · 콜백 생성 · IdP 주소는 모두 이 반환값만 쓴다(원본에 경로를 잇지 않는다).
 * 정규화 = 파서의 href(호스트 소문자 · 기본 포트 443 생략 · 경로의 . / .. 정리). 단, 원본에 경로가 없으면 파서가 붙인 `/`는 뗀다(OIDC 발급자 비교가 글자 그대로라서).
 */
export function normalizeHttpsUrl(v: string, opts: { query?: boolean } = {}): string | null {
  if (typeof v !== 'string' || !v || v.length > AUTH_POLICY_LIMITS.url || urlRawBad(v)) return null;
  // 스킴은 대소문자 무시(RFC 3986 §3.1 — OIDC 발급자 · NEODB_PUBLIC_URL). 소문자 https:// 제한은 IdP 주소 입력(parseAuthPolicy sso.entryUrl)에만 둔다(TP4301-R15 301b 수정 1)
  const auth = /^https:\/\/([^/?]+)/i.exec(v)?.[1];
  if (!auth || auth.includes('@') || (!opts.query && v.includes('?'))) return null;
  let u: ParsedUrl;
  try {
    u = new URL(v);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || !u.hostname || u.username || u.password || u.hash) return null;
  if (u.port !== '' && !(Number(u.port) >= 1 && Number(u.port) <= 65535)) return null;
  if (!opts.query && u.search) return null;
  let out = u.href;
  const rest = v.slice('https://'.length + auth.length);
  if (u.pathname === '/' && (rest === '' || rest.startsWith('?'))) {
    const i = out.indexOf('/', 'https://'.length);
    out = out.slice(0, i) + out.slice(i + 1);
  }
  return out.length <= AUTH_POLICY_LIMITS.url ? out : null;
}
export function isHttpsUrl(v: string, opts: { query?: boolean } = {}): boolean {
  return normalizeHttpsUrl(v, opts) !== null;
}
/** RFC 3986 §2 글자 — unreserved · reserved(gen-delims · sub-delims) · pct-encoded(% + 16진 두 자리)만 */
const URI_CHARS = /^(?:[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=]|%[0-9A-Fa-f]{2})*$/;
/** RFC 3986 §3.2 authority(사용자 정보 없음 — 발급자에 쓰지 않는다) = IP-literal 또는 reg-name, 그리고 숫자 포트 */
const URI_AUTHORITY = /^(?:\[[^\]]*\]|(?:[A-Za-z0-9\-._~!$&'()*+,;=]|%[0-9A-Fa-f]{2})*)(?::[0-9]*)?$/;
/** RFC 3986 §3.2.2 dec-octet(0 ~ 255, 앞자리 0 없음) 네 개 = IPv4address */
const IPV4 = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])$/;
/** RFC 3986 §3.2.2 IPv6address — h16(16진 1 ~ 4자리) 8개(끝 둘은 IPv4address로 쓸 수 있음), `::`는 한 번만(h16 0개 이상을 줄임) */
function ipv6Ok(s: string): boolean {
  const dbl = s.indexOf('::');
  if (dbl >= 0 && s.indexOf('::', dbl + 1) >= 0) return false;
  const split = (p: string): string[] => (p === '' ? [] : p.split(':'));
  const groups = dbl >= 0 ? [...split(s.slice(0, dbl)), ...split(s.slice(dbl + 2))] : s.split(':');
  let count = 0;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i]!;
    // IPv4 표기는 주소의 마지막 32비트 자리에만 — 원문 끝이어야 한다(`192.0.2.1::`처럼 뒤에 압축 구간이 오면 거절, TP4301-R16 301b 수정 1)
    if (i === groups.length - 1 && g.includes('.') && s.endsWith(g)) {
      if (!IPV4.test(g)) return false;
      count += 2;
    } else if (/^[0-9A-Fa-f]{1,4}$/.test(g)) count += 1;
    else return false;
  }
  return dbl >= 0 ? count <= 7 : count === 8;
}
/** RFC 3986 §3.2.2 IP-literal 안쪽 = IPv6address 또는 IPvFuture("v" 1*HEXDIG "." 1*( unreserved / sub-delims / ":" )) — TP4301-R14 301b. 영역 ID(%25…, RFC 6874)는 받지 않는다 */
const ipLiteralOk = (s: string): boolean => /^[vV][0-9A-Fa-f]+\.[A-Za-z0-9\-._~!$&'()*+,;=:]+$/.test(s) || ipv6Ok(s);
/**
 * 절대 URI 문법(RFC 3986 §3, TP4301-R12 수정 5) — `스킴 ":" hier-part [ "?" query ] [ "#" fragment ]`.
 * 허용 글자 밖(`|` · `{` · `^` · `"` · `<` · 공백 · 비ASCII 등) · 잘못된 퍼센트 인코딩 · `#` 두 번 · authority 밖의 `[ ]` · 숫자 아닌 포트를 거절한다.
 * 발급자(SAML IdP entityID · OIDC iss)는 식별자라 검사만 하고 값을 바꾸지 않는다.
 */
export function uriSyntaxOk(v: string): boolean {
  if (typeof v !== 'string' || !URI_CHARS.test(v)) return false;
  const m = /^[A-Za-z][A-Za-z0-9+.-]*:/.exec(v);
  if (!m) return false;
  let rest = v.slice(m[0].length);
  const hashAt = rest.indexOf('#');
  if (hashAt >= 0) {
    if (/[#[\]]/.test(rest.slice(hashAt + 1))) return false;
    rest = rest.slice(0, hashAt);
  }
  const qAt = rest.indexOf('?');
  if (qAt >= 0) {
    if (/[[\]]/.test(rest.slice(qAt + 1))) return false;
    rest = rest.slice(0, qAt);
  }
  if (rest.startsWith('//')) {
    const end = rest.indexOf('/', 2);
    const authority = end < 0 ? rest.slice(2) : rest.slice(2, end);
    if (!URI_AUTHORITY.test(authority)) return false;
    // 대괄호 호스트 = IP-literal(IPv6address · IPvFuture, TP4301-R14 301b)
    if (authority.startsWith('[') && !ipLiteralOk(authority.slice(1, authority.indexOf(']')))) return false;
    rest = end < 0 ? '' : rest.slice(end);
  }
  return !/[[\]]/.test(rest);
}
/**
 * 발급자(IdP 식별자) 검사(TP4301-R10 수정 4) — **발급자는 식별자 문자열이라 정규화 · 다듬기를 하지 않는다**: 저장 · iss 비교 · SAML Issuer 비교는 원본 그대로.
 * 이 함수는 검사만 한다(반환값으로 바꾸지 않음). 정규화 값(normalizeHttpsUrl 반환)은 **접속하는 주소**(IdP 엔드포인트 · 콜백)에만 쓴다.
 * - OIDC iss: 원본이 https 주소 검사(normalizeHttpsUrl — 공백 · 제어 문자 · 사용자 정보 · 조각 · 물음표 뒤 칸 거절)를 통과해야 한다(OIDC Discovery 1.0 §3: https, query · fragment 없음).
 * - SAML IdP entityID: URI 식별자 — https만이 아니다(http · urn도 쓰인다, 예 ADFS 기본값 http://…/adfs/services/trust). 보이는 ASCII만(공백 · 제어 문자 거절) · `스킴:` 시작 ·
 *   `//` 주소 형태면 사용자 정보(`@`) 없음.
 * - 두 프로토콜 모두 RFC 3986 URI 문법(uriSyntaxOk — 수정 5, TP4301-R12: `urn:kda:idp|bad` 거절).
 */
export function ssoIssuerOk(v: string, protocol: SsoProtocol): boolean {
  if (typeof v !== 'string' || !v || v.length > AUTH_POLICY_LIMITS.issuer || !uriSyntaxOk(v)) return false;
  if (protocol === 'oidc') return normalizeHttpsUrl(v) !== null;
  if (!/^[!-~]+$/.test(v) || !/^[A-Za-z][A-Za-z0-9+.-]*:./.test(v)) return false;
  const auth = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/([^/?#]*)/.exec(v)?.[1];
  return auth === undefined || (auth !== '' && !auth.includes('@'));
}
/**
 * OIDC 돌아오기 주소 = 정규화한 NEODB_PUBLIC_URL(끝 / 뗌) + 콜백 경로. 원본은 다듬지 않는다(앞뒤 공백 · 제어 문자도 거절).
 * 만든 콜백 주소도 같은 검사 함수로 다시 보고, 정규화 값이 그대로일 때만 쓴다(아니면 null → 저장 409 sso_config_incomplete).
 */
export function oidcCallbackUrl(publicUrl: string | undefined): string | null {
  const base = publicUrl === undefined ? null : normalizeHttpsUrl(publicUrl);
  if (!base) return null;
  const url = base.replace(/\/+$/, '') + SSO_OIDC_CALLBACK_PATH;
  return normalizeHttpsUrl(url) === url ? url : null;
}
export const SSO_ENV_KEYS = Object.freeze({
  issuer: 'NEODB_SSO_ISSUER', clientId: 'NEODB_SSO_CLIENT_ID', spEntityId: 'NEODB_SSO_SP_ENTITY_ID', certRef: 'NEODB_SSO_IDP_CERT_FILE',
  clientSecretRef: 'NEODB_SSO_CLIENT_SECRET_FILE', idClaim: 'NEODB_SSO_ID_CLAIM',
});
/**
 * 파싱 결과의 SSO 설정(수정 5, TP4301-R10) — IdP 주소를 **둘 다** 들고 다닌다.
 * - entryUrl = 정규화 값(접속하는 주소 — normalizeHttpsUrl 반환).
 * - entryUrlRaw = 관리자가 넣은 **원문**(저장 · 발급자를 비운 OIDC의 발급자 대체). 원문이 정규화 값과 같으면 두지 않는다 → 읽을 때는 ssoEntryUrlRaw.
 * 저장(PUT /auth/policy)은 authPolicyToStore로 바꾼 모양(IdP 주소 칸 = 원문)만 쓴다. 읽은 행은 접속 때마다 정규화한다(rules effectiveSsoProvider).
 */
export type ParsedSsoConfig = SsoProviderConfig & { entryUrlRaw?: string };
export interface ParsedAuthPolicyBody { mode: AuthMode; sso: ParsedSsoConfig | null; breakGlassNets: string[] }
/** IdP 주소 원문 — 파싱 결과(entryUrlRaw가 있으면 그것)와 저장 · 읽은 행(entryUrl = 원문) 모두 */
export const ssoEntryUrlRaw = (cfg: Pick<ParsedSsoConfig, 'entryUrl' | 'entryUrlRaw'>): string => cfg.entryUrlRaw ?? cfg.entryUrl;
/** 저장 모양 — IdP 주소 칸(iam.auth_policy.sso_entry_url)은 원문, 파싱 결과에만 있는 entryUrlRaw 칸은 싣지 않는다 */
export function authPolicyToStore(v: ParsedAuthPolicyBody): AuthPolicyBody {
  if (v.sso === null) return { mode: v.mode, sso: null, breakGlassNets: v.breakGlassNets };
  const { protocol, issuer, clientId, spEntityId, certRef, clientSecretRef, idClaim } = v.sso;
  return { mode: v.mode, breakGlassNets: v.breakGlassNets, sso: { protocol, entryUrl: ssoEntryUrlRaw(v.sso), issuer, clientId, spEntityId, certRef, clientSecretRef, idClaim } };
}
export type SsoIssuerSource = 'config' | 'env' | 'entryUrl';
/**
 * 발급자 결정 한 곳(수정 5, TP4301-R10 · R11) — 순서: 저장한 발급자(명시) → 환경 변수 NEODB_SSO_ISSUER(비운 칸 채움, 기존 우선순위 유지) → (OIDC만) IdP 주소 **원문**.
 * 고른 값은 **다듬지 않고** 글자 그대로 돌려준다(환경 변수도 trim하지 않음 — 공백이 섞이면 ok false). 검사는 ssoIssuerOk(프로토콜별 · URI 문법).
 * 응답 iss · SAML Issuer 비교(rules ssoIssuerMatches)는 이 issuer를 글자 그대로 쓴다. IdP 주소가 무효면 대신 쓸 값이 없다(issuer null).
 */
export function resolveSsoIssuer(
  cfg: Pick<ParsedSsoConfig, 'protocol' | 'entryUrl' | 'entryUrlRaw' | 'issuer'>, env: Readonly<Record<string, string | undefined>>,
): { ok: boolean; issuer: string | null; from: SsoIssuerSource | null } {
  const pick = (issuer: string, from: SsoIssuerSource) => ({ ok: ssoIssuerOk(issuer, cfg.protocol), issuer, from });
  if (cfg.issuer !== null) return pick(cfg.issuer, 'config');
  const e = env[SSO_ENV_KEYS.issuer];
  if (e !== undefined && e !== '') return pick(e, 'env');
  const raw = ssoEntryUrlRaw(cfg);
  if (cfg.protocol === 'oidc' && normalizeHttpsUrl(raw, { query: true }) !== null) return pick(raw, 'entryUrl');
  return { ok: true, issuer: null, from: null };
}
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
export const AUTH_POLICY_CONFLICTS = ['no_break_glass_admin', 'sso_config_incomplete'] as const;
export type AuthPolicyConflict = (typeof AUTH_POLICY_CONFLICTS)[number];
export const AUTH_POLICY_CONFLICT_TEXT: Readonly<Record<AuthPolicyConflict, string>> = {
  no_break_glass_admin: 'SSO만 쓰려면 비상 로그인할 수 있는 관리자(ID · 비밀번호 계정, 사용 중)가 한 명 이상 있을 때만 바꿀 수 있습니다',
  sso_config_incomplete: '저장하지 않았습니다. SSO 설정이 모자랍니다. SAML은 발급자 · IdP 주소 · 인증서 참조 · SP entityID, OIDC는 발급자 · 클라이언트 ID · 비밀값 참조 · 돌아오기 주소가 있어야 합니다',
};
/** SSO 기능 상태 거절(409 CONFLICT_STATE detail.reason) — ID만 모드에서 SSO 시작 · SSO만이 아닌데 비상 로그인 */
export const SSO_STATE_CONFLICTS = ['sso_off', 'break_glass_off'] as const;
export type SsoStateConflict = (typeof SSO_STATE_CONFLICTS)[number];

type Fail = Extract<OrgParsed<never>, { ok: false }>;
const malformed: Fail = { ok: false, code: 'VALIDATION_MALFORMED', message: '요청을 처리하지 않았습니다. 요청 내용이 올바르지 않습니다. 새로고침한 뒤 다시 시도하세요' };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) => Object.keys(o).every((k) => keys.includes(k));
const fmt = (field: string, message: string): Fail => ({ ok: false, field, code: 'VALIDATION_FORMAT', message });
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
/** opts.secretsDir = 비밀 폴더(secretsDirFromEnv) — 인증서 · 클라이언트 비밀값 참조 범위(D-136 ③) */
/** 결과의 sso는 IdP 주소 원문과 정규화 값을 따로 둔다(ParsedSsoConfig, 수정 5) — 저장은 authPolicyToStore(원문) */
export function parseAuthPolicy(body: unknown, opts: SecretScopeOpts = {}): OrgParsed<ParsedAuthPolicyBody> {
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
  // 원본을 그대로 검사 함수에 넘긴다(TP4301-R03 수정 4) — 앞뒤 공백도 다듬지 않고 거절. 빈칸뿐이면 입력 없음.
  // 원문(entryUrlRaw — 저장 · 발급자 대체)과 정규화 값(entryUrl — 접속)을 둘 다 남긴다(TP4301-R10 수정 5)
  if (!s.entryUrl.trim()) return need;
  const entryUrlRaw = s.entryUrl;
  const entryUrl = normalizeHttpsUrl(entryUrlRaw, { query: true });
  // 스킴은 원문에서 소문자 https:// 만(TP4301-R13 · R15 — 원문을 저장하므로 DB 제약 auth_policy_url_ck · 응답 스키마 pattern ^https:// 와 같은 규칙, 대문자 · 섞임 거절)
  if (entryUrl === null || !entryUrlRaw.startsWith('https://')) return fmt('sso.entryUrl', 'IdP 주소는 https://로 시작하는 주소입니다');
  const L = AUTH_POLICY_LIMITS;
  const protocol = s.protocol as SsoProtocol;
  // 발급자 = 식별자 — 다듬기 · 정규화 없이 원본 그대로 검사 · 저장(TP4301-R10 수정 4). 빈칸뿐이면 비움(환경 변수 · IdP 주소로 채움)
  const issuer: OrgParsed<string | null> =
    s.issuer === undefined || s.issuer === null || (typeof s.issuer === 'string' && !s.issuer.trim()) ? { ok: true, value: null }
      : typeof s.issuer === 'string' && ssoIssuerOk(s.issuer, protocol) ? { ok: true, value: s.issuer }
        : fmt('sso.issuer', `issuer 형식이 맞지 않습니다`);
  if (!issuer.ok) return issuer;
  const clientId = opt(s, 'clientId', L.clientId, (v) => /^[!-~]+$/.test(v), 'sso.clientId');
  if (!clientId.ok) return clientId;
  const spEntityId = opt(s, 'spEntityId', L.issuer, (v) => !/\s/.test(v), 'sso.spEntityId');
  if (!spEntityId.ok) return spEntityId;
  const certRef = opt(s, 'certRef', L.secretRef, isSecretRef, 'sso.certRef');
  if (!certRef.ok) return certRef;
  const clientSecretRef = opt(s, 'clientSecretRef', L.secretRef, isSecretRef, 'sso.clientSecretRef');
  if (!clientSecretRef.ok) return clientSecretRef;
  for (const [k, v] of [['certRef', certRef.value], ['clientSecretRef', clientSecretRef.value]] as const) {
    const sc = v === null ? 'ok' : secretRefScope(v, opts.secretsDir ?? SECRETS_DIR_DEFAULT);
    if (sc !== 'ok') return fmt(`sso.${k}`, SECRET_REF_SCOPE_TEXT[sc]);
  }
  const idClaim = opt(s, 'idClaim', L.idClaim, (v) => /^[A-Za-z][A-Za-z0-9_:.\-/]*$/.test(v) && !SSO_FORBIDDEN_ID_CLAIMS.includes(v.toLowerCase()), 'sso.idClaim');
  if (!idClaim.ok) return idClaim;
  return {
    ok: true,
    value: {
      mode, breakGlassNets: nets,
      sso: { protocol, entryUrl, ...(entryUrlRaw !== entryUrl ? { entryUrlRaw } : {}), issuer: issuer.value, clientId: clientId.value, spEntityId: spEntityId.value, certRef: certRef.value, clientSecretRef: clientSecretRef.value, idClaim: idClaim.value },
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
 * no_subject = 불변 식별자 없음, subject_mismatch = OIDC UserInfo sub가 검증된 ID 토큰 sub와 다름(oidcUserInfoSubOk), unlinked = 연결된 계정 · 연결 클레임으로 찾을 계정 없음,
 * local_account = 연결 클레임으로 찾은 계정이 ID · 비밀번호(local) 계정이라 자동 연결하지 않음(D-136 ②), link_conflict = 그 계정이 같은 발급자의 다른 식별자와 이미 연결됨,
 * stopped · account_expired · locked = 계정 상태, mode_off = ID만 모드로 바뀜, idp_error = IdP가 오류로 돌려보냄.
 */
export const SSO_FAIL_REASONS = [
  'mode_off', 'state', 'expired', 'replay', 'nonce', 'in_response_to', 'signature', 'issuer', 'audience', 'assertion_expired',
  'no_subject', 'subject_mismatch', 'unlinked', 'local_account', 'link_conflict', 'stopped', 'account_expired', 'locked', 'idp_error',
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

/** OIDC UserInfo를 쓸 때 — UserInfo sub는 검증된 ID 토큰 sub와 정확히 같아야 한다(OpenID Connect Core §5.3.2, D-136 ②). 아니면 subject_mismatch */
export const oidcUserInfoSubOk = (idTokenSub: unknown, userInfoSub: unknown): boolean =>
  typeof idTokenSub === 'string' && idTokenSub.length > 0 && userInfoSub === idTokenSub;

/**
 * 돌아오기 응답 본문(200 text/html — TP4301-05). 302(api)는 본문을 이 함수로만 만들고 헤더는 SSO_RETURN_HEADERS를 그대로 붙인다.
 * ① 이동할 곳은 출력 직전에 다시 확인 — 같은 출처 경로(isSafeReturnPath) 또는 실패 주소(ssoFailPath 모양)만, 아니면 '/'(javascript: · //다른 사이트 · 역슬래시 거절)
 * ② HTML 속성 인코딩(& " ' < >) ③ 스크립트 없음(meta refresh만 — CSP 그대로).
 */
const SSO_FAIL_PATH_RE = /^\/login\?fail=(?:1|stopped|expired)&err=E-\d{8}-[A-Z0-9]{4,12}$/;
export const ssoReturnTarget = (t: unknown): string => (isSafeReturnPath(t) || (typeof t === 'string' && SSO_FAIL_PATH_RE.test(t)) ? t : '/');
export const htmlAttrEncode = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const ssoReturnHtml = (target: unknown): string => `<!doctype html><meta http-equiv="refresh" content="0;url=${htmlAttrEncode(ssoReturnTarget(target))}">`;
/** 시작 응답 헤더 — 흐름 값(state · nonce가 담긴 IdP 주소)을 캐시에 남기지 않는다 */
export const SSO_START_HEADERS: Readonly<Record<string, string>> = Object.freeze({ 'Cache-Control': 'no-store' });
/** 돌아오기 응답 헤더 — 캐시 없음 · 다음 화면으로 갈 때 돌아오기 주소(code · state · SAMLResponse)를 Referer로 넘기지 않는다 */
export const SSO_RETURN_HEADERS: Readonly<Record<string, string>> = Object.freeze({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });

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
