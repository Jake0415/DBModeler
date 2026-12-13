/**
 * 홈 값 읽기(SC-55) — 계약에 있는 값만. 권한이 없는 값은 부르지 않는다(enabled — 권한 없는 사람의 네트워크 탭에 403이 찍히지 않게).
 * 실패하면 undefined로 남겨 그 행 · 섹션을 그리지 않는다(거짓 0건 금지 — 조정자 판정 ⑤).
 * - org 작업은 api.request(설정 › 기관 orgApi와 같은 방식 — 메인 체크아웃의 api-client dist에 org 작업 id가 아직 없다)
 * - 관리 변경 확인 요청 · 이름 · 부서 수정 요청: orgListAdminRequests(status=wait) · 내 신청 확인 대기: orgListMyAdminRequests
 * - 결재 공백: 시스템(catalogListSystems) · 그 시스템 첫 영역(areasList) · 사용자(iamListUsers)로 rules lineGaps(목업 lineGaps({ type: 'model', area, req: '_none' }))
 * - 기관 전체 기한 넘김 · 오래 머무는 결재 · 막힘 사유: approvalsGetStats(기관 전체 집계 — Admin은 진행 중 문서를 다 볼 수 없어 목록으로 셀 수 없다)
 */
import { useQuery } from '@tanstack/react-query';
import type { Area, ApprovalStats, System, UserItem } from '@neodb/api-client';
import type { AdminRequest } from '../settings/org/orgApi';
import type { Actor } from '@neodb/domain';
import { lineGaps, type RulesCtx } from '@neodb/rules';
import { useApi, useMeData } from '../../context';

const PAGE = 200;
type Page<T> = { items: T[]; nextCursor: string | null };

/** 커서를 끝까지 이어 받는다 — 같은 커서가 다시 오면 멈춘다 */
async function all<T>(get: (cursor: string | undefined) => Promise<{ ok: true; data: Page<T> } | { ok: false }>): Promise<T[]> {
  const out: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const r = await get(cursor);
    if (!r.ok) throw new Error('home load');
    out.push(...r.data.items);
    if (cursor) seen.add(cursor);
    cursor = r.data.nextCursor ?? undefined;
  } while (cursor && !seen.has(cursor));
  return out;
}

const opts = { retry: false, refetchOnWindowFocus: false, staleTime: 30_000 } as const;

/** 대기 중인 관리 변경 요청(확인 · 이름 · 부서 수정) */
export function useWaitingAdminRequests(enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<AdminRequest[]>({
    ...opts,
    queryKey: ['home', 'admin-requests', me.id],
    enabled,
    queryFn: ({ signal }) => all<AdminRequest>((cursor) => api.request<Page<AdminRequest>>('GET', '/api/v1/admin-requests', { query: { status: 'wait', limit: 50, ...(cursor ? { cursor } : {}) }, signal })),
  });
}

/** 내가 낸 관리 변경 요청(최근 50건) */
export function useMyAdminRequests(enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<AdminRequest[]>({
    ...opts,
    queryKey: ['home', 'my-admin-requests', me.id],
    enabled,
    queryFn: async ({ signal }) => {
      const r = await api.request<{ items: AdminRequest[] }>('GET', '/api/v1/me/admin-requests', { signal });
      if (!r.ok) throw new Error('home load');
      return r.data.items;
    },
  });
}

/** 결재 집계(기관 전체 — 기간 전체) */
export function useApprStats(enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<ApprovalStats>({
    ...opts,
    queryKey: ['home', 'stats', me.id],
    enabled,
    queryFn: async ({ signal }) => {
      const r = await api.call('approvalsGetStats', { query: { period: 'all' }, signal });
      if (!r.ok) throw new Error('home load');
      return r.data;
    },
  });
}

/** 후보 큐 · 판단 대기 수 */
export function useCandWait(enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<number>({
    ...opts,
    queryKey: ['home', 'cand-open', me.id],
    enabled,
    queryFn: async ({ signal }) =>
      (await all((cursor) => api.call('candidatesList', { query: { state: 'open', limit: PAGE, ...(cursor ? { cursor } : {}) }, signal }))).length,
  });
}

/** 조회만 — 표준 사전 항목 수(빈 검색의 총건수) */
export function useDictCount(enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<number>({
    ...opts,
    queryKey: ['home', 'dict-count', me.id],
    enabled,
    queryFn: async ({ signal }) => {
      const r = await api.call('dictionarySearchItems', { query: { limit: 1 }, signal });
      if (!r.ok) throw new Error('home load');
      return r.data.total;
    },
  });
}

export interface SysAreas {
  system: System;
  areas: Area[];
}

/** 볼 수 있는 시스템과 그 업무 영역(bad = 미준수 수를 함께) */
export function useSystemsAreas(enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<SysAreas[]>({
    ...opts,
    queryKey: ['home', 'systems-areas', me.id],
    enabled,
    queryFn: async ({ signal }) => {
      const systems = await all<System>((cursor) => api.call('catalogListSystems', { query: { limit: PAGE, ...(cursor ? { cursor } : {}) }, signal }));
      return Promise.all(
        systems.map(async (system) => ({
          system,
          areas: await all<Area>((cursor) => api.call('areasList', { path: { code: system.code }, query: { bad: true, limit: PAGE, ...(cursor ? { cursor } : {}) }, signal })),
        })),
      );
    },
  });
}

/** 사용자 목록 행 → 권한 판정에 쓰는 Actor */
export function userToActor(u: UserItem): Actor {
  const a: Actor = { id: u.id, name: u.name, roles: [...u.roles], systems: [...u.systems], areas: [...u.areas], status: u.status, kind: u.kind, pwTemp: u.pwTemp };
  if (u.until) a.until = u.until;
  if (u.viewScope) a.viewScope = u.viewScope;
  return a;
}

/** 결재 공백 — 영역이 있는 시스템마다 첫 영역의 모델 확정 결재선에 처리할 사람이 없는 단계가 있으면 그 시스템 이름(목업 home.html 107줄) */
export function gapSystems(sa: readonly SysAreas[], users: readonly UserItem[], today: string): string[] {
  const areaSys = new Map<string, string>();
  sa.forEach((x) => x.areas.forEach((a) => areaSys.set(a.id, x.system.code)));
  const finalModel: Record<string, boolean> = {};
  sa.forEach((x) => {
    if (!x.system.finalModel) finalModel[x.system.code] = false;
  });
  const ctx: RulesCtx = { today, org: { finalDict: true, finalModel }, users: users.map(userToActor), systemOfArea: (id) => areaSys.get(id) ?? null };
  return sa
    .filter((x) => {
      const a = x.areas.find((y) => !y.off);
      return !!a && lineGaps(ctx, { type: 'model', area: a.id, req: '_none' }).length > 0;
    })
    .map((x) => x.system.name);
}

