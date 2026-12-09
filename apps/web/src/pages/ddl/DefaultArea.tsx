/**
 * 주소에 area가 없을 때(MS-ddl-1) — 목업 ddl.html 86줄 `AREA = … : defArea()`(app.js 261 — 편집할 수 있는 첫 영역, 없으면 첫 영역)처럼 기본 영역으로 연다.
 * 볼 수 있는 시스템(API가 model.view 범위로 거른 목록)을 차례로 보며 영역 목록을 읽고, 고른 영역을 주소에 넣어 바꿔 끼운다(나머지 쿼리는 그대로).
 * 영역 목록을 못 읽은 시스템은 건너뛴다 — 모두 실패하면 첫 오류, 열 영역이 없으면 빈 상태(404 화면 아님).
 */
import { Navigate, useLocation } from 'react-router';
import { useQueries } from '@tanstack/react-query';
import type { Area } from '@neodb/api-client';
import { canUser } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { meToActor, rulesCtxFor } from '../../session/access';
import { CatalogError, areasKey, useSystems } from '../system/useCatalog';
import { AreaFail } from './AreaHead';
import { defaultAreaOf } from './ddlRules';

export function DefaultArea({ path, what }: { path: string; what: string }) {
  const loc = useLocation();
  const me = useMeData();
  const today = useToday();
  const api = useApi();
  const systems = useSystems();
  // 주소의 system이 있으면 그 시스템만 본다(TPG6F07-05) — 볼 수 없는 코드면 빈 목록(빈 상태)
  const want = new URLSearchParams(loc.search).get('system');
  const list = (systems.data ?? []).filter((s) => !want || s.code === want);
  const areaQs = useQueries({
    queries: list.map((sy) => ({
      queryKey: areasKey(sy.code),
      queryFn: async ({ signal }: { signal: AbortSignal }): Promise<Area[]> => {
        const out: Area[] = [];
        let cursor: string | null = null;
        for (;;) {
          const r: Awaited<ReturnType<typeof api.call<'areasList'>>> = await api.call('areasList', { path: { code: sy.code }, query: cursor ? { limit: 200, cursor } : { limit: 200 }, signal });
          if (!r.ok) throw new CatalogError(r.status, r.error);
          out.push(...r.data.items);
          if (!r.data.nextCursor) return out;
          cursor = r.data.nextCursor;
        }
      },
    })),
  });
  if (systems.error) return <AreaFail error={systems.error} onRetry={() => void systems.refetch()} what={what} />;
  if (!systems.data || areaQs.some((q) => q.isPending)) return <div className="caption muted u-tc u-p-24" aria-busy="true">불러오는 중…</div>;
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const pick = defaultAreaOf(
    list.map((sy, i) => ({ code: sy.code, areas: areaQs[i]!.data ?? [] })),
    (code) => canUser(ctx, actor, 'model.edit', { system: code }),
    want,
  );
  if (!pick) {
    const err = areaQs.length && areaQs.every((q) => q.error) ? areaQs[0]!.error : null;
    if (err) return <AreaFail error={err} onRetry={() => areaQs.forEach((q) => void q.refetch())} what={what} />;
    return <div className="page vempty">열 수 있는 업무 영역이 없습니다</div>;
  }
  const q = new URLSearchParams(loc.search);
  q.set('area', pick);
  return <Navigate to={`${path}?${q.toString()}`} replace />;
}
