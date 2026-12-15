/**
 * 설정 › 사용자 계정 패널이 읽는 T-P5-001 계약(읽기만) — 담당 시스템 선택지 · 계정 삭제 확인 · 결재 공백.
 * - 담당 시스템 선택지(iamListUserSystemOptions): 사용 중지 · 삭제(30일 보관) 시스템까지 — 꼬리표 domain userSysTag(BH-settings-149) · 안내 stoppedSysNote(128)
 * - 삭제 확인(iamGetUserDeleteCheck): 다른 사람 계정을 열 때 — 키를 사용자 목록 키(USERS_QUERY_KEY) 아래에 두어 목록 무효화가 이것도 다시 읽게
 * - 결재 공백(iamGetApprovalGaps): 계정 저장 · 사용 중지 · 삭제 뒤 한 번 — 공백이 있으면 domain apprGapText 오류 알림(129 · 137, 목업 751줄 warnGaps)
 * 실패한 읽기는 알리지 않는다(안내 · 꼬리표 없이 그린다 — 쓰기의 성공 알림은 이미 보였다)
 */
import { useQuery } from '@tanstack/react-query';
import type { UserDeleteCheck, UserSystemOption } from '@neodb/api-client';
import { apprGapText } from '@neodb/domain';
import type { ApiClient } from '@neodb/api-client';
import { useApi } from '../../context';
import { USERS_QUERY_KEY } from './useUsers';

export const USER_SYS_OPTS_KEY = ['iam', 'user-system-options'] as const;
export const deleteCheckKey = (id: string) => [...USERS_QUERY_KEY, id, 'delete-check'] as const;

export function useUserSysOptions(enabled: boolean) {
  const api = useApi();
  return useQuery<UserSystemOption[]>({
    queryKey: USER_SYS_OPTS_KEY,
    enabled,
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('iamListUserSystemOptions', { signal });
      if (!r.ok) throw new Error(r.error.message);
      return r.data.items;
    },
  });
}

export function useDeleteCheck(id: string | null) {
  const api = useApi();
  return useQuery<UserDeleteCheck>({
    queryKey: deleteCheckKey(id ?? ''),
    enabled: !!id,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('iamGetUserDeleteCheck', { path: { id: id! }, signal });
      if (!r.ok) throw new Error(r.error.message);
      return r.data;
    },
  });
}

/** 결재 공백 경고 글 — 공백이 없거나 읽지 못하면 null */
export async function approvalGapText(api: ApiClient): Promise<string | null> {
  try {
    const r = await api.call('iamGetApprovalGaps', {});
    return r.ok ? apprGapText(r.data.gaps) : null;
  } catch {
    return null;
  }
}
