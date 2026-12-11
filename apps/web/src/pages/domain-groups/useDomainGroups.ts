/** 도메인 그룹 · 분류 목록 — 사전 · 직접 등록의 그룹 칸이 같이 쓴다(읽기만 — dict.view). 읽는 중 · 못 읽으면 undefined */
import { useQuery } from '@tanstack/react-query';
import { useApi, useMeData } from '../../context';
import { DG_KEY, dgList, type DomainGroup, type DomainGroupList } from './dgPort';

export const dgListKey = (uid: string) => [...DG_KEY, 'list', uid] as const;

export function useDomainGroups(enabled = true): readonly DomainGroup[] | undefined {
  const api = useApi();
  const me = useMeData();
  return useQuery<DomainGroupList>({
    queryKey: [...dgListKey(me.id), 'ref'],
    queryFn: async ({ signal }) => {
      const r = await dgList(api, signal);
      if (!r.ok) throw new Error('domain-groups');
      return r.data;
    },
    enabled,
    retry: false,
    staleTime: 60_000,
  }).data?.items;
}

/** 그룹 id → 이름(결재함 · 변경 내역 · 바구니의 분류 줄). 모르거나 아직 못 읽었으면 id 그대로 */
export function useGroupName(enabled: boolean): (id: string) => string {
  const groups = useDomainGroups(enabled);
  return (id) => groups?.find((g) => g.id === id)?.name ?? id;
}
