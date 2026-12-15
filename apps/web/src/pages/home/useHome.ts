/**
 * 홈 값 읽기(SC-55) — 계약에 있는 값만. 권한이 없는 값은 부르지 않는다(enabled — 권한 없는 사람의 네트워크 탭에 403이 찍히지 않게).
 * 실패하면 undefined로 남겨 그 행 · 섹션을 그리지 않는다(거짓 0건 금지 — 조정자 판정 ⑤).
 * - org 작업은 api.request(설정 › 기관 orgApi와 같은 방식 — 메인 체크아웃의 api-client dist에 org 작업 id가 아직 없다)
 * - 관리 변경 확인 요청 · 이름 · 부서 수정 요청: orgListAdminRequests(status=wait) · 내 신청 확인 대기: orgListMyAdminRequests
 * - 결재 공백: 시스템(catalogListSystems) · 그 시스템 첫 영역(areasList) · 사용자(iamListUsers)로 rules lineGaps(목업 lineGaps({ type: 'model', area, req: '_none' }))
 * - 기관 전체 기한 넘김 · 오래 머무는 결재 · 막힘 사유: approvalsGetStats(기관 전체 집계 — Admin은 진행 중 문서를 다 볼 수 없어 목록으로 셀 수 없다)
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Area, ApprovalStats, Candidate, CommonEdition, DictChange, HomeSummary, PublicationState, System, UserItem } from '@neodb/api-client';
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

/**
 * 홈 집계(homeGetSummary — @session, 서버가 부른 사람의 열람 범위로 셈): 재검사 실패(BH-home-012) · 연결 신청 대기(021) ·
 * 업무 영역 다음 행동 linkWait(026) · 막힘 사유(040)에 쓴다(T-P5-006)
 */
export function useHomeSummary(enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<HomeSummary>({
    ...opts,
    queryKey: ['home', 'summary', me.id],
    enabled,
    queryFn: async ({ signal }) => {
      const r = await api.call('homeGetSummary', { signal });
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

/**
 * 응답 판이 물은 판인가(F-1532) — 작업본 = work, 확정본 = 그 판의 confirmed, 제출 사본 = review, 기본값(결재 중 영역의 둘째 조회) = 마지막 확정본(confirmed).
 * 목록을 읽은 뒤 첫 결재가 회수되면 기본값이 작업본을 돌려준다 — 그 값을 이전 ‘검토’ 행에 붙이지 않는다
 */
export function compMatches(q: CompQuery, basis: { kind: string; ver: number }): boolean {
  if (q.basis === 'work') return basis.kind === 'work';
  if (q.basis === 'confirmed') return basis.kind === 'confirmed' && basis.ver === q.ver;
  if (q.basis === 'review') return basis.kind === 'review';
  return basis.kind === 'confirmed';
}

/** 준수율 동시 요청 수(F-1525) */
export const COMP_PAR = 4;

/** 항목마다 fn을 부르되 동시에 limit개까지만(F-1525 — 영역이 많아도 요청이 한꺼번에 몰리지 않게) */
export async function mapLimit<T>(items: readonly T[], limit: number, fn: (x: T) => Promise<void>): Promise<void> {
  let next = 0;
  const run = async (): Promise<void> => {
    while (next < items.length) {
      const x = items[next++]!;
      await fn(x);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}

/**
 * 영역마다 준수(outputsGetCompliance — 모델 화면과 같은 수). 영역 id → 준수.
 * 부르는 쪽이 화면에 보이는 영역만 넘긴다(F-1525). 응답 판이 영역 목록의 상태와 다르면 그 행은 ‘—’로 두고 영역 목록을 다시 읽는다(F-1532)
 */
export function useAreaComps(areas: readonly Area[] | undefined, enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  const qc = useQueryClient();
  const keys = (areas ?? []).map((a) => [a.id, a.version.state, a.version.ver] as const);
  return useQuery<Map<string, CompVal>>({
    ...opts,
    queryKey: ['home', 'compliance', me.id, keys],
    enabled: enabled && !!areas,
    queryFn: async ({ signal }) => {
      const out = new Map<string, CompVal>();
      let stale = false;
      await mapLimit(areas ?? [], COMP_PAR, async (a) => {
        let v: CompVal = 'fail';
        for (const q of compQueries(a.version)) {
          const r = await api.call('outputsGetCompliance', { path: { areaId: a.id }, ...(q.basis ? { query: q } : {}), signal });
          if (r.ok) {
            if (r.data.basis && !compMatches(q, r.data.basis)) {
              stale = true;
              break;
            }
            const { tot, bad } = r.data;
            v = { tot, bad, rate: tot ? Math.floor(((tot - bad) / tot) * 100) : null };
            break;
          }
          if (r.status === 401) throw new Error('home load');
          // 제출 사본을 볼 수 없거나 그사이 바뀐 버전(403 · 404)만 다음 기준으로 — 그 밖의 실패는 이 행만 ‘—’
          if (r.status !== 403 && r.status !== 404) break;
        }
        out.set(a.id, v);
      });
      // 판이 어긋난 영역이 있으면 영역 목록(상태 · 판)을 다시 읽는다 — 새 상태로 키가 바뀌면 준수도 다시 조회
      if (stale) void qc.invalidateQueries({ queryKey: ['home', 'systems-areas', me.id] });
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

/** 사전 변경을 몇 쪽까지 읽나(× PAGE = 1만 건) */
export const CHANGE_PAGES = 50;

/** 사전 변경(최신부터) — from(YYYY-MM-DD, 한국 날짜)보다 오래된 쪽은 더 읽지 않는다. 상한에 닿으면 partial(F-1526) */
export function useDictChanges(from: string, enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<{ items: DictChange[]; partial: boolean }>({
    ...opts,
    queryKey: ['home', 'dict-changes', me.id, from],
    enabled,
    queryFn: async ({ signal }) => {
      const out: DictChange[] = [];
      // 상한(CHANGE_PAGES쪽 × PAGE건 = 1만 건)에 닿을 때까지 기간 시작(from)에 못 닿으면 일부만 읽은 것(F-1526)
      let partial = true;
      for (let page = 1; page <= CHANGE_PAGES; page++) {
        const r = await api.call('dictionaryListChanges', { query: { per: 'all', act: 'all', limit: PAGE, page }, signal });
        if (!r.ok) throw new Error('home load');
        out.push(...r.data.items);
        const last = r.data.items[r.data.items.length - 1];
        if (!last || out.length >= r.data.total || kstDay(last.at) < from) {
          partial = false;
          break;
        }
      }
      return { items: out.filter((c) => kstDay(c.at) >= from), partial };
    },
  });
}

/**
 * 내 후보(목업 home.html 179줄 c.loc.some(l => l.by === ME.id), BH-home-037) — 목록의 mine(본인이 등록했거나 발생 위치를 더함, 서버 판정)으로 고른다.
 * 후보마다 상세를 부르지 않는다(F-1531 — 후보가 많으면 상세 조회가 끝날 때까지 늦게 떴다)
 */
export function useAllCands(enabled: boolean) {
  const api = useApi();
  const me = useMeData();
  return useQuery<{ list: Candidate[] }>({
    ...opts,
    queryKey: ['home', 'cands', me.id],
    enabled,
    queryFn: async ({ signal }) => ({
      list: await all<Candidate>((cursor) => api.call('candidatesList', { query: { state: 'all', limit: PAGE, ...(cursor ? { cursor } : {}) }, signal })),
    }),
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

