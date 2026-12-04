/**
 * 돌아갈 주소 검사 — F-148 · 리뷰 TP108-02. 로그인 뒤 이동 · 세션 만료 배너 · 오류 화면 [다시 시도] · [다시 로그인하고 이어서 작업] · SessionGate가
 * 이 함수의 결과만 쓴다(이동 · 링크에 넣는 값 = 검사한 값).
 * - 검사는 **이동에 실제로 쓰는 최종 문자열**에 한다: URL로 정규화(점 경로 풀기)한 경로 + 검색 + 해시가 ‘/’로 시작하고 ‘//’ · ‘/\’로 시작하지 않으며,
 *   역슬래시 · 제어 문자가 없고(인코딩해 숨긴 ‘/’ · ‘\’ · 제어 문자도), 다시 new URL(x, 출처)로 풀어도 같은 출처 · 같은 문자열이어야 한다.
 *   (예: ‘/.//evil.example’은 정규화하면 ‘//evil.example’ — 프로토콜 상대 주소라 거부)
 * - 로그인 · 오류 화면 자신(목업 error.html 29줄)은 라우터가 맞추는 그대로 판별한다(matchRoutes — 대소문자 무시 · 퍼센트 인코딩 풀기 · 끝 ‘/’).
 * 거부하면 null — 부르는 쪽이 ‘홈’ · ‘/’로 바꾼다(BH-login-007).
 */
import { matchRoutes } from 'react-router';
import { screenOf } from '../screens';

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
/** App.tsx의 세션 없는 화면 — 돌아갈 곳이 될 수 없다 */
const SELF_ROUTES = [{ path: '/login' }, { path: '/error' }];

const originOf = (origin: string): string | null => {
  try {
    return new URL(origin).origin;
  } catch {
    return null;
  }
};

/** 앞부분이 프로토콜 상대(‘//’)나 역슬래시 꼴 · 역슬래시 · 제어 문자 */
const unsafeShape = (s: string) => !s.startsWith('/') || s.startsWith('//') || s.includes('\\') || CONTROL.test(s);

/** 이동 · 링크에 그대로 넣어도 같은 출처의 앱 경로인 최종 문자열인가 */
function isFinalAppPath(s: string, base: string): boolean {
  if (unsafeShape(s)) return false;
  // 경로 부분을 풀어 본 모양 — 인코딩한 ‘/’ · ‘\’ · 제어 문자로 위 검사를 비껴가지 못하게(/%2F%2Fevil · /%5Cevil · /%00), 풀 수 없으면 거부
  let decoded: string;
  try {
    decoded = decodeURIComponent(s.split(/[?#]/)[0]!);
  } catch {
    return false;
  }
  if (unsafeShape(decoded)) return false;
  // 다시 풀어도 같은 출처 · 같은 문자열 — 더 정규화될 것이 없는 값만(검사한 값과 이동하는 값이 같다)
  const again = new URL(s, base);
  return again.origin === base && again.pathname + again.search + again.hash === s;
}

/** 로그인 · 오류 화면 자신인가 — 라우터가 이 경로를 그 화면으로 맞추는가 */
const isSelf = (s: string) => matchRoutes(SELF_ROUTES, s) !== null;

/**
 * 세션이 끝나서 가는 화면(로그인 · 오류 안내)인가 — 로그아웃 성공(/error?code=logout) · 세션 만료(401 → /login) · 권한 회수(/error?code=403).
 * 미저장 입력 확인(useBlocker)은 이 이동을 막지 않는다(TP109-09) — 서버 세션은 이미 끝났거나 이 화면을 쓸 수 없다.
 */
export const isSessionExit = (pathname: string): boolean => isSelf(pathname);

/** 앱 내부 경로(정규화한 경로 + 검색 + 해시 — 이동 · 링크에 그대로 쓰는 값) 또는 null */
export function safeReturnTo(v: unknown, origin: string = window.location.origin): string | null {
  // 원문 검사 먼저 — URL 파서가 지우는 탭 · 줄바꿈이나 ‘/’로 바꾸는 역슬래시로 ‘//’를 만들지 못하게
  if (typeof v !== 'string' || unsafeShape(v)) return null;
  const base = originOf(origin);
  if (!base) return null;
  let u: URL;
  try {
    u = new URL(v, base);
  } catch {
    return null;
  }
  const out = u.pathname + u.search + u.hash;
  if (u.origin !== base || !isFinalAppPath(out, base) || isSelf(out)) return null;
  return out;
}

/** document.referrer 같은 전체 주소 — 같은 출처면 그 경로를 같은 검사로, 아니면 null */
export function sameOriginReferrer(href: string, origin: string = window.location.origin): string | null {
  if (!href) return null;
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  if (u.origin !== originOf(origin)) return null;
  return safeReturnTo(u.pathname + u.search + u.hash, origin);
}

/** 돌아갈 화면 이름 — 화면 목록 이름의 앞부분(목업 login.html 59줄: ( · — 앞), 없거나 검사 실패면 ‘홈’ */
export function returnName(path: string | null): string {
  if (!path) return '홈';
  const s = screenOf(path.split(/[?#]/)[0]!);
  return s ? s.title.split(/[(·—]/)[0]!.trim() : '홈';
}
