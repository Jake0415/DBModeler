/**
 * catalog 읽기 — 시스템 목록 · 시스템 하나 · 업무 영역 목록 · 시스템 타입 매핑. api-client 생성 operation으로만 부른다.
 * 목록은 커서를 끝까지 따라가 한 번에 받는다(시스템 · 영역은 수십 개 규모 — 화면이 칩 · 고르기로 거른다).
 * 실패는 CatalogError(상태 · 오류)로 던지고, 화면이 authRedirect(401 · 403) · 404 · 실패 문구로 나눈다.
 */
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { Area, System, SystemTypeMap } from '@neodb/api-client';
import type { ApiError } from '@neodb/domain';
import { useApi } from '../../context';
import { identityEpochNow } from '../../session/sessionIdentity';

export class CatalogError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
  ) {
    super(error.message);
  }
}

export const CATALOG_KEY = ['catalog'] as const;
export const systemsKey = () => [...CATALOG_KEY, 'systems'] as const;
export const systemKey = (code: string) => [...CATALOG_KEY, 'system', code] as const;
export const areasKey = (code: string) => [...CATALOG_KEY, 'areas', code] as const;
export const typeMapKey = (code: string) => [...CATALOG_KEY, 'type-map', code] as const;

const LIMIT = 200;

/** 커서를 끝까지 따라가 한 목록으로 */
async function allPages<T>(get: (cursor: string | null) => Promise<{ items: T[]; nextCursor: string | null }>): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | null = null;
  for (;;) {
    const p: { items: T[]; nextCursor: string | null } = await get(cursor);
    out.push(...p.items);
    if (!p.nextCursor) return out;
    cursor = p.nextCursor;
  }
}
const pageQuery = (cursor: string | null): { limit: number; cursor?: string } => (cursor ? { limit: LIMIT, cursor } : { limit: LIMIT });

/** 시스템 목록 전부(조회 범위는 API가 거른 그대로) — 공유 캐시(useSystems)와 시스템 바꾸기 메뉴 전용 조회가 같이 쓴다 */
export function fetchSystems(api: ReturnType<typeof useApi>, signal: AbortSignal): Promise<System[]> {
  return allPages(async (cursor) => {
    const r = await api.call('catalogListSystems', { query: pageQuery(cursor), signal });
    if (!r.ok) throw new CatalogError(r.status, r.error);
    return r.data;
  });
}

/**
 * 변경 결과 시스템 하나를 공유 시스템 목록 캐시에 넣는다 — 변경을 시작한 때의 정체 epoch(startEpoch)가 지금과 같을 때만(TP2407f-R4-01 · D-056).
 * 그사이 계정 정체가 바뀌었으면 이전 계정의 결과는 버리고 목록을 무효화만 한다(새 계정으로 진행 중인 다시 읽기는 취소하지 않음).
 */
export function putSystemInList(qc: QueryClient, s: System, startEpoch: number): void {
  if (startEpoch !== identityEpochNow()) {
    void qc.invalidateQueries({ queryKey: systemsKey(), exact: true }, { cancelRefetch: false });
    return;
  }
  qc.setQueryData<System[]>(systemsKey(), (xs) => (xs ? (xs.some((x) => x.code === s.code) ? xs.map((x) => (x.code === s.code ? s : x)) : [...xs, s]) : [s]));
}

export function useSystems(enabled = true, o: { passive?: boolean } = {}) {
  const api = useApi();
  return useQuery({
    queryKey: systemsKey(),
    enabled,
    ...(o.passive ? { retryOnMount: false, refetchOnMount: false as const } : {}),
    queryFn: ({ signal }): Promise<System[]> => fetchSystems(api, signal),
  });
}

export function useSystem(code: string | null) {
  const api = useApi();
  return useQuery({
    queryKey: systemKey(code ?? ''),
    enabled: !!code,
    queryFn: async ({ signal }): Promise<System> => {
      const r = await api.call('catalogGetSystem', { path: { code: code! }, signal });
      if (!r.ok) throw new CatalogError(r.status, r.error);
      return r.data;
    },
  });
}

/** passive = 곁에서 같이 보기(모델 트리) — 이미 받았거나 실패한 목록을 다시 부르지 않는다(화면의 실패 · [다시 시도]를 건드리지 않게) */
export function useAreas(code: string | null, o: { passive?: boolean } = {}) {
  const api = useApi();
  const failed = useQueryClient().getQueryState(areasKey(code ?? ''))?.status === 'error';
  return useQuery({
    queryKey: areasKey(code ?? ''),
    enabled: !!code && !(o.passive && failed),
    ...(o.passive ? { retryOnMount: false, refetchOnMount: false as const } : {}),
    queryFn: async ({ signal }): Promise<Area[]> => {
      return allPages(async (cursor) => {
        const r = await api.call('areasList', { path: { code: code! }, query: pageQuery(cursor), signal });
        if (!r.ok) throw new CatalogError(r.status, r.error);
        return r.data;
      });
    },
  });
}

/** 영역마다 미준수 수([시스템 전체] 카드 — BH-model-108). 서버가 모델을 모두 읽어 세므로 목록(useAreas)과 따로, 화면을 열 때만 부른다. 볼 수 있는 모델이 없는 영역은 빠진다 */
export function useAreaBads(code: string) {
  const api = useApi();
  return useQuery({
    queryKey: [...areasKey(code), 'bad'],
    staleTime: 0,
    queryFn: async ({ signal }): Promise<Map<string, number>> => {
      const all = await allPages<Area>(async (cursor) => {
        const r = await api.call('areasList', { path: { code }, query: { ...pageQuery(cursor), bad: true }, signal });
        if (!r.ok) throw new CatalogError(r.status, r.error);
        return r.data;
      });
      return new Map(all.flatMap((a) => (a.bad === undefined ? [] : [[a.id, a.bad]])));
    },
  });
}

export function useTypeMap(code: string | null) {
  const api = useApi();
  return useQuery({
    queryKey: typeMapKey(code ?? ''),
    enabled: !!code,
    queryFn: async ({ signal }): Promise<SystemTypeMap> => {
      const r = await api.call('typesGetSystemMap', { path: { code: code! }, signal });
      if (!r.ok) throw new CatalogError(r.status, r.error);
      return r.data;
    },
  });
}
