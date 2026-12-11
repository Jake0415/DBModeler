// 이 버전이 쓰는 용어 중 지금 사전에서 삭제된 것(BH-model-536 · 537 · F-809) · 문서에 남은 사람 이름(F-530)
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ApiClient } from '@neodb/api-client';
import type { LiveItems } from '@neodb/model-doc';

const EMPTY: ReadonlySet<string> = new Set();

/** 삭제된 용어 이름 — 표준(ok) 속성이 하나도 없으면 묻지 않는다. 읽지 못하면 빈 집합(표시 없음) */
export function useGoneTerms(api: ApiClient, areaId: string, ver: number | null, items: Pick<LiveItems, 'entities'>, on: boolean): ReadonlySet<string> {
  const std = useMemo(() => items.entities.some((e) => !e.ref && e.attrs.some((a) => a.s === 'ok')), [items.entities]);
  const q = useQuery({
    queryKey: ['model-dict-links', areaId, ver],
    queryFn: async ({ signal }) => {
      const r = await api.call('modelVersionsGetDictLinks', { path: { areaId, ver: ver! }, signal });
      if (!r.ok) throw new Error(r.error.message);
      return r.data.goneTerms;
    },
    enabled: on && ver !== null && std,
    refetchOnWindowFocus: true,
    retry: false,
  });
  return useMemo(() => (q.data?.length ? new Set(q.data) : EMPTY), [q.data]);
}

/** 이 버전 문서에 남은 사람 id → 이름 — 없으면(지워진 계정 · 못 읽음) undefined */
export function usePeople(api: ApiClient, areaId: string, ver: number, on: boolean): (id: string) => string | undefined {
  const q = useQuery({
    queryKey: ['model-people', areaId, ver],
    queryFn: async ({ signal }) => {
      const r = await api.call('modelVersionsListPeople', { path: { areaId, ver }, signal });
      if (!r.ok) throw new Error(r.error.message);
      return r.data.items;
    },
    enabled: on,
    retry: false,
  });
  const map = useMemo(() => new Map((q.data ?? []).map((x) => [x.id, x.name])), [q.data]);
  return (id) => map.get(id);
}
