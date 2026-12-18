/**
 * 세션 · 권한 실패의 이동 갈래 — SessionGate(authGetMe)와 화면의 목록 요청이 함께 쓴다(지시서 T-P1-10 10번).
 * - 401 → /login?from=<온 곳> — SESSION_EXPIRED면 &expired=1, SESSION_REVOKED면 &revoked=1
 * - 403 SESSION_PASSWORD_CHANGE_REQUIRED(변경 전용 세션) → /login?from=<온 곳>
 * - 403 권한 거부 → forbidden(need · what)을 주면 그 오류 주소, 아니면 /error?code=403 + 서버 문구(domain code일 때만 — navigation state)
 * - 그 밖 → null(부르는 쪽이 정한다)
 * 온 곳(here)은 session/returnTo로 검사한 값만 넘긴다.
 */
import { scopeDeniedDetail } from '@neodb/domain';
import { isPwChangeOnly } from './authError';
import { markSessionExpired } from './sessionExpiry';

export type Redirect = { to: string; state: { reason: string } | null };

/** 로그인 · 오류 화면 주소 — 온 곳(검사 통과한 것만)과 덧붙일 값 */
export function withFrom(path: string, from: string | null, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  if (from) p.set('from', from);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

/**
 * 범위 거부의 시스템 코드(F-1260 · D-123 ⑤) — 서버가 403 FORBIDDEN_SCOPE의 detail.systemCode로 돌려준 사용자 입력 코드만(꼴 검사 domain scopeDeniedDetail).
 * 업무 영역으로 거부하면 서버가 싣지 않으므로 없음 — 화면이 영역 → 시스템을 짐작해 채우지 않는다(존재 숨김).
 */
export function deniedSystem(e: { code: string; detail?: unknown }): string | undefined {
  if (e.code !== 'FORBIDDEN_SCOPE' || typeof e.detail !== 'object' || e.detail === null) return undefined;
  return scopeDeniedDetail((e.detail as { systemCode?: unknown }).systemCode)?.systemCode;
}

/** 403 오류 화면 주소 — need · what · scope는 URLSearchParams로(손으로 이어 붙이지 않음). scope(범위 밖 시스템 코드)가 있으면 오류 화면이 범위 문구 + [담당 시스템 추가 요청](목업 error.html 46 ~ 55줄) */
export function forbiddenPath(need?: string, what?: string, scope?: string): string {
  const p = new URLSearchParams({ code: '403' });
  if (need) p.set('need', need);
  if (what) p.set('what', what);
  // 빈 문자열 = 범위 거부지만 코드를 모름(영역 거부 — 존재 숨김) → 빈 &scope=(F-1769). 꼴이 틀린 코드는 버린다(TP4203-01)
  const sc = scope === '' ? '' : scopeDeniedDetail(scope)?.systemCode;
  if (sc !== undefined) p.set('scope', sc);
  return `/error?${p.toString()}`;
}

export function authRedirect(status: number, e: { code: string; message: string; detail?: unknown }, here: string | null, forbidden?: { need: string; what: string }): Redirect | null {
  if (status === 401) {
    // 세션 만료로 확인 — 영역 창 입력 보관 사유(F-1203 · TP6G7D-03). 변경 전용 세션 403 아래 갈래는 세우지 않는다
    markSessionExpired();
    const extra: Record<string, string> = e.code === 'SESSION_EXPIRED' ? { expired: '1' } : e.code === 'SESSION_REVOKED' ? { revoked: '1' } : {};
    return { to: withFrom('/login', here, extra), state: null };
  }
  if (isPwChangeOnly(status, e)) return { to: withFrom('/login', here), state: null };
  if (status === 403) {
    const scope = deniedSystem(e);
    if (forbidden) return { to: forbiddenPath(forbidden.need, forbidden.what, scope), state: null };
    // 소문자 code는 api-client가 서버 문구를 버려 SERVER_INTERNAL의 일반 문구만 남는다 — 이유로 쓰지 않는다
    return { to: scope ? forbiddenPath(undefined, undefined, scope) : '/error?code=403', state: e.code !== 'SERVER_INTERNAL' && e.message ? { reason: e.message } : null };
  }
  return null;
}
