/**
 * 설정 › 사용자 계정 패널이 읽는 관리 변경 확인 요청(T-P4-104) — 대기 중인 요청 전부(역할 부여 · 넓히기 · 이름 · 부서 수정).
 * 키는 기관 탭의 AR_KEY(['org', 'admin-requests', 'wait']) 아래에 둔다 — 그쪽 무효화가 이 목록도 다시 읽게.
 * 실패하면 띠를 그리지 않는다(확인 대기 배지는 목록의 pendingRoles로 따로 보인다).
 */
import { useQuery } from '@tanstack/react-query';
import { useApi } from '../../context';
import { orgApi, type AdminRequest } from './org/orgApi';

export const USER_AR_KEY = ['org', 'admin-requests', 'wait', 'users'] as const;

export function useUserAdminRequests(enabled = true) {
  const api = useApi();
  return useQuery<AdminRequest[]>({
    queryKey: USER_AR_KEY,
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const out: AdminRequest[] = [];
      let cursor: string | null = null;
      for (;;) {
        const r = await orgApi.waitingRequests(api, cursor, signal);
        if (!r.ok) throw new Error(r.error.message);
        out.push(...r.data.items);
        if (!r.data.nextCursor) return out;
        cursor = r.data.nextCursor;
      }
    },
  });
}
