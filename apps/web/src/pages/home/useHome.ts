/**
 * 홈 값 읽기(SC-55) — 계약에 있는 값만. 권한이 없는 값은 부르지 않는다(enabled — 권한 없는 사람의 네트워크 탭에 403이 찍히지 않게).
 * 실패하면 undefined로 남겨 그 행 · 섹션을 그리지 않는다(거짓 0건 금지 — 조정자 판정 ⑤).
 * - org 작업은 api.request(설정 › 기관 orgApi와 같은 방식 — 메인 체크아웃의 api-client dist에 org 작업 id가 아직 없다)
 * - 관리 변경 확인 요청 · 이름 · 부서 수정 요청: orgListAdminRequests(status=wait) · 내 신청 확인 대기: orgListMyAdminRequests
 * - 결재 공백: 시스템(catalogListSystems) · 그 시스템 첫 영역(areasList) · 사용자(iamListUsers)로 rules lineGaps(목업 lineGaps({ type: 'model', area, req: '_none' }))
 * - 기관 전체 기한 넘김 · 오래 머무는 결재 · 막힘 사유: approvalsGetStats(기관 전체 집계 — Admin은 진행 중 문서를 다 볼 수 없어 목록으로 셀 수 없다)
 */
import { useQuery } from '@tanstack/react-query';
import type { Area, ApprovalStats, Candidate, CommonEdition, DictChange, PublicationState, System, UserItem } from '@neodb/api-client';
import { kstDay, type AreaComp } from './sections';
import type { AdminRequest } from '../settings/org/orgApi';
import type { Actor } from '@neodb/domain';
import { lineGaps, offRules, type RulesCtx } from '@neodb/rules';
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

type CompQuery = { basis?: 'confirmed' | 'review' | 'work'; ver?: number };

/**
 * 준수율 조회 기준 — areasList의 미준수 수(api outputs/area-bad.ts areaBads)와 같은 판(TP4G6S8-01 · BH-home-027):
 * 작업 중 = 작업본, 확정 = 그 확정본, 결재 중 = 제출 사본(볼 수 없으면 기본값 = 마지막 확정본 — app.js areaView)
 */
export function compQueries(v: Area['version']): CompQuery[] {
  if (v.state === 'edit') return [{ basis: 'work' }];
  if (v.state === 'confirmed') return [{ basis: 'confirmed', ver: v.ver }];
  return [{ basis: 'review' }, {}];
}

/** 영역 하나의 준수 — 못 읽으면 'fail'(그 행만 ‘—’, TP4G6S8-02 · BH-home-023 · 024). 세션이 끝난 401만 전체 실패 */
export type CompVal = AreaComp | 'fail';

/** 영역마다 준수(outputsGetCompliance — 모델 화면과 같은 수). 영역 id → 준수 */
export function useAreaComps(areas: readonly Area[] | undefined, enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  const keys = (areas ?? []).map((a) => [a.id, a.version.state, a.version.ver] as const);
  return useQuery<Map<string, CompVal>>({
    ...opts,
    queryKey: ['home', 'compliance', me.id, keys],
    enabled: enabled && !!areas,
    queryFn: async ({ signal }) => {
      const out = new Map<string, CompVal>();
      await Promise.all(
        (areas ?? []).map(async (a) => {
          let v: CompVal = 'fail';
          for (const q of compQueries(a.version)) {
            const r = await api.call('outputsGetCompliance', { path: { areaId: a.id }, ...(q.basis ? { query: q } : {}), signal });
            if (r.ok) {
              const { tot, bad } = r.data;
              v = { tot, bad, rate: tot ? Math.floor(((tot - bad) / tot) * 100) : null };
              break;
            }
            if (r.status === 401) throw new Error('home load');
            // 제출 사본을 볼 수 없거나 그사이 바뀐 버전(403 · 404)만 다음 기준으로 — 그 밖의 실패는 이 행만 ‘—’
            if (r.status !== 403 && r.status !== 404) break;
          }
          out.set(a.id, v);
        }),
      );
      return out;
    },
  });
}

/** 운영 목표 준수율(approvalsGetPolicy goalPct — settings 권한에만 있는 값) */
export function useGoal(enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<number | null>({
    ...opts,
    queryKey: ['home', 'goal', me.id],
    enabled,
    queryFn: async ({ signal }) => {
      const r = await api.call('approvalsGetPolicy', { signal });
      if (!r.ok) throw new Error('home load');
      return r.data.goalPct ?? null;
    },
  });
}

/** 검수 기준 판(rulePolicyGet ver) · 꺼 둔 규칙 이름(@neodb/rules offRules — 목업 offRulesHtml, BH-home-028) */
export function useRulesVer(enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<{ ver: number; off: string[] }>({
    ...opts,
    queryKey: ['home', 'rules-ver', me.id],
    enabled,
    queryFn: async ({ signal }) => {
      const r = await api.call('rulePolicyGet', { signal });
      if (!r.ok) throw new Error('home load');
      return { ver: r.data.ver, off: offRules(r.data.body) };
    },
  });
}

/** 머리 판 링크 — 공통표준 현재 판 · 기관 사전 공표 상태 */
export function useHeadEditions(enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<{ common: CommonEdition[]; pub: PublicationState }>({
    ...opts,
    queryKey: ['home', 'editions', me.id],
    enabled,
    queryFn: async ({ signal }) => {
      const [c, p] = await Promise.all([api.call('dictionaryListCommonEditions', { signal }), api.call('publicationsGetState', { signal })]);
      if (!c.ok || !p.ok) throw new Error('home load');
      return { common: c.data.items, pub: p.data };
    },
  });
}

/** 사전 변경(최신부터) — from(YYYY-MM-DD, 한국 날짜)보다 오래된 쪽은 더 읽지 않는다 */
export function useDictChanges(from: string, enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<DictChange[]>({
    ...opts,
    queryKey: ['home', 'dict-changes', me.id, from],
    enabled,
    queryFn: async ({ signal }) => {
      const out: DictChange[] = [];
      for (let page = 1; page <= 50; page++) {
        const r = await api.call('dictionaryListChanges', { query: { per: 'all', act: 'all', limit: PAGE, page }, signal });
        if (!r.ok) throw new Error('home load');
        out.push(...r.data.items);
        const last = r.data.items[r.data.items.length - 1];
        if (!last || out.length >= r.data.total || kstDay(last.at) < from) break;
      }
      return out.filter((c) => kstDay(c.at) >= from);
    },
  });
}

/** 상세를 동시에 몇 건까지 부르나 */
const DETAIL_PAR = 4;

/**
 * 후보 전체 + 발생 위치를 더한 사람(내 후보 — 목업 home.html 179줄 c.loc.some(l => l.by === ME.id), TP4G6S8-03 · BH-home-037).
 * 목록에는 최초 요청자만 있어, 내가 만들지 않은 후보는 상세(candidatesGet places[].by.id)로 확인한다. 볼 수 없거나 상세를 읽지 못한 후보는 건너뛴다(401만 전체 실패)
 */
export function useAllCands(enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<{ list: Candidate[]; placedBy: Map<string, string[]> }>({
    ...opts,
    queryKey: ['home', 'cands', me.id],
    enabled,
    queryFn: async ({ signal }) => {
      const list = await all<Candidate>((cursor) => api.call('candidatesList', { query: { state: 'all', limit: PAGE, ...(cursor ? { cursor } : {}) }, signal }));
      const todo = list.filter((c) => c.createdBy.id !== me.id);
      const placedBy = new Map<string, string[]>();
      for (let i = 0; i < todo.length; i += DETAIL_PAR) {
        await Promise.all(
          todo.slice(i, i + DETAIL_PAR).map(async (c) => {
            const r = await api.call('candidatesGet', { path: { id: c.id }, signal });
            // 상세 오류는 그 후보 판정에만 — 판정 못한 후보는 넣지 않고 나머지(목록에서 확인된 내 후보 포함)는 그대로(TP4G6S8-R02). 세션이 끝난 401만 전체 실패
            if (r.ok) placedBy.set(c.id, r.data.places.map((p) => p.by.id));
            else if (r.status === 401) throw new Error('home load');
          }),
        );
      }
      return { list, placedBy };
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

