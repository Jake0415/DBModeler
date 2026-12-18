/**
 * 다른 탭에서 사용자가 바뀌었나(같은 세션 쿠키 — 목업 liveRoleChanged app.js 1424) — 실행 직전 나를 다시 묻는다.
 * 시스템 화면(SystemPage)에서 쓰던 것을 설정 › 기관 저장(BH-settings-038)도 함께 쓰도록 옮겼다.
 * same = 같은 사용자, other = 바뀜(지금 사용자), unknown = 확인 실패 — 확인 실패를 같은 사용자로 보지 않는다(TPG6F07-01: 쓰기를 보내지 않고 다시 누르게)
 * session = 로그인이 끝남(401 · 비밀번호 변경 전용 세션) — 다시 눌러도 같으니 로그인 화면으로 보낸다(F-857)
 */
import type { ApiClient, Me } from '@neodb/api-client';
import type { ApiError } from '@neodb/domain';
import { isPwChangeOnly } from './authError';

export type UserCheck = { kind: 'same'; now: Me } | { kind: 'other'; now: Me } | { kind: 'unknown' } | { kind: 'session'; status: number; error: ApiError };

export async function checkUser(api: ApiClient, me: Pick<Me, 'id'>): Promise<UserCheck> {
  try {
    const r = await api.call('authGetMe', {});
    if (!r.ok) return r.status === 401 || isPwChangeOnly(r.status, r.error) ? { kind: 'session', status: r.status, error: r.error } : { kind: 'unknown' };
    return r.data.id !== me.id ? { kind: 'other', now: r.data } : { kind: 'same', now: r.data };
  } catch {
    return { kind: 'unknown' };
  }
}

/** 사용자 확인 실패(TPG6F07-01) — 창 · 입력은 그대로, 다시 누르면 다시 확인 */
export const USER_UNKNOWN = '지금 사용자를 확인하지 못했습니다 — 잠시 뒤 다시 누르세요';

/** 목업 staleRoleToast(app.js 1436) 문구 */
export const staleUserText = (now: Pick<Me, 'name'>) => `다른 탭에서 사용자가 바뀌었습니다(지금 ${now.name}) — 새로고침한 뒤 다시 처리하세요`;
