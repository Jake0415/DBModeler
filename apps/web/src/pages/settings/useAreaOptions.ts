/**
 * 할당 업무 영역 선택지(T-P2-605 · 목업 settings.html 633줄) — 시스템 목록(catalogListSystems) → 시스템마다 업무 영역(areasList), 사용 중지 영역 제외.
 * 순서: 시스템 이름 → 영역 이름(서버 순). 실패하면 isError(칸에 안내) — 저장 검사는 서버가 한다(400).
 */
import { useQuery } from '@tanstack/react-query';
import type { Area, System } from '@neodb/api-client';
import { useApi } from '../../context';
import { CATALOG_KEY } from '../system/useCatalog';
import type { AreaOption } from './userRules';

const LIMIT = 200;
export const areaOptionsKey = () => [...CATALOG_KEY, 'area-options'] as const;

type Page<T> = { items: T[]; nextCursor: string | null };
async function allPages<T>(get: (q: { limit: number; cursor?: string }) => Promise<Page<T>>): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | null = null;
  for (;;) {
    const p: Page<T> = await get(cursor ? { limit: LIMIT, cursor } : { limit: LIMIT });
    out.push(...p.items);
    if (!p.nextCursor) return out;
    cursor = p.nextCursor;
  }
}

export function useAreaOptions(enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: areaOptionsKey(),
    enabled,
    queryFn: async ({ signal }): Promise<AreaOption[]> => {
      const systems = await allPages<System>(async (query) => {
        const r = await api.call('catalogListSystems', { query, signal });
        if (!r.ok) throw new Error(r.error.message);
        return r.data;
      });
      const out: AreaOption[] = [];
      for (const s of [...systems].sort((a, b) => a.name.localeCompare(b.name, 'ko'))) {
        const areas = await allPages<Area>(async (query) => {
          const r = await api.call('areasList', { path: { code: s.code }, query, signal });
          if (!r.ok) throw new Error(r.error.message);
          return r.data;
        });
        for (const a of areas) if (!a.off) out.push({ id: a.id, name: a.name, systemCode: a.systemCode, systemName: s.name });
      }
      return out;
    },
  });
}
