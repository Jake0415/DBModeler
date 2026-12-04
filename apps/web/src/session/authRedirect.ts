/**
 * 세션 · 권한 실패의 이동 갈래 — SessionGate(authGetMe)와 화면의 목록 요청이 함께 쓴다(지시서 T-P1-10 10번).
 * - 401 → /login?from=<온 곳> — SESSION_EXPIRED면 &expired=1, SESSION_REVOKED면 &revoked=1
 * - 403 SESSION_PASSWORD_CHANGE_REQUIRED(변경 전용 세션) → /login?from=<온 곳>
 * - 403 권한 거부 → forbidden(need · what)을 주면 그 오류 주소, 아니면 /error?code=403 + 서버 문구(domain code일 때만 — navigation state)
 * - 그 밖 → null(부르는 쪽이 정한다)
 * 온 곳(here)은 session/returnTo로 검사한 값만 넘긴다.
 */
import { isPwChangeOnly } from './authError';

export type Redirect = { to: string; state: { reason: string } | null };

/** 로그인 · 오류 화면 주소 — 온 곳(검사 통과한 것만)과 덧붙일 값 */
export function withFrom(path: string, from: string | null, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  if (from) p.set('from', from);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

/** 403 오류 화면 주소 — need · what은 URLSearchParams로(손으로 이어 붙이지 않음) */
export function forbiddenPath(need?: string, what?: string): string {
  const p = new URLSearchParams({ code: '403' });
  if (need) p.set('need', need);
  if (what) p.set('what', what);
  return `/error?${p.toString()}`;
}

export function authRedirect(status: number, e: { code: string; message: string }, here: string | null, forbidden?: { need: string; what: string }): Redirect | null {
  if (status === 401) {
    const extra: Record<string, string> = e.code === 'SESSION_EXPIRED' ? { expired: '1' } : e.code === 'SESSION_REVOKED' ? { revoked: '1' } : {};
    return { to: withFrom('/login', here, extra), state: null };
  }
  if (isPwChangeOnly(status, e)) return { to: withFrom('/login', here), state: null };
  if (status === 403) {
    if (forbidden) return { to: forbiddenPath(forbidden.need, forbidden.what), state: null };
    // 소문자 code는 api-client가 서버 문구를 버려 SERVER_INTERNAL의 일반 문구만 남는다 — 이유로 쓰지 않는다
    return { to: '/error?code=403', state: e.code !== 'SERVER_INTERNAL' && e.message ? { reason: e.message } : null };
  }
  return null;
}
