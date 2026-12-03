/**
 * 돌아갈 주소 검사 — F-148. 로그인 뒤 이동 · 세션 만료 배너 · 오류 화면 [다시 시도] · [다시 로그인하고 이어서 작업] · SessionGate가 함께 쓴다.
 * 허용: 같은 출처의 앱 내부 경로만(‘/’로 시작). 거부: 프로토콜 상대(//) · 역슬래시 · 스킴 · 제어 문자 · 상대 경로,
 * 로그인 · 오류 화면 자신(목업 error.html 29줄). 거부하면 null — 부르는 쪽이 ‘홈’ · ‘/’로 바꾼다(BH-login-007).
 */
import { screenOf } from '../screens';

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
const SELF = /^\/(login|error)(\/|$)/;

const originOf = (origin: string): string | null => {
  try {
    return new URL(origin).origin;
  } catch {
    return null;
  }
};

/** 앱 내부 경로(경로 + 검색 + 해시, 정규화) 또는 null */
export function safeReturnTo(v: unknown, origin: string = window.location.origin): string | null {
  if (typeof v !== 'string' || !v.startsWith('/') || v.startsWith('//') || v.includes('\\') || CONTROL.test(v)) return null;
  const base = originOf(origin);
  if (!base) return null;
  let u: URL;
  try {
    u = new URL(v, base);
  } catch {
    return null;
  }
  if (u.origin !== base || SELF.test(u.pathname)) return null;
  return u.pathname + u.search + u.hash;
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
