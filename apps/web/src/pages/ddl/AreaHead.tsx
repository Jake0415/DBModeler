/**
 * 영역 화면(DDL · 산출물) 공용 — 영역 읽기(catalog areasGet) · 경로(시스템 / 영역) · ‘영역 화면’ 메뉴(목업 app.js areaNav 1793줄 — 모델 · 표준 맞추기 · DDL · 산출물).
 * 사본을 주소로 연 경우(?snap=) 모델 · DDL · 산출물 링크에 &snap=을 유지하고 표준 맞추기 툴팁에 ‘· 작업본 기준’(BH-ddl-003).
 * 영역 · 시스템 읽기 실패: 403 FORBIDDEN_SCOPE는 오류 화면(need ‘이 시스템 조회 범위’), 그 밖은 catalog 공통 처리(CatalogFail).
 */
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router';
import type { Area, System } from '@neodb/api-client';
import { useApi } from '../../context';
import { deniedSystem, forbiddenPath } from '../../session/authRedirect';
import { useOpenedSystem } from '../../shell/openedSystem';
import { CatalogFail } from '../system/CatalogFail';
import { CATALOG_KEY, CatalogError, useSystem } from '../system/useCatalog';

export const NEED_VIEW = '이 시스템 조회 범위';

/** 영역 한 건 조회 캐시 키 — 버전을 바꾼 쪽(model-confirm [v<n+1> 작업 시작])이 무효화한다 */
export const areaKey = (areaId: string) => [...CATALOG_KEY, 'area', areaId] as const;

export function useArea(areaId: string | null) {
  const api = useApi();
  return useQuery({
    queryKey: areaKey(areaId ?? ''),
    enabled: !!areaId,
    queryFn: async ({ signal }): Promise<Area> => {
      const r = await api.call('areasGet', { path: { areaId: areaId! }, signal });
      if (!r.ok) throw new CatalogError(r.status, r.error);
      return r.data;
    },
  });
}

/** 영역 + 그 시스템. 다 읽으면 ready */
export function useAreaSystem(areaId: string | null): { area?: Area; system?: System; error: unknown; retry: () => void } {
  const a = useArea(areaId);
  const s = useSystem(a.data?.systemCode ?? null);
  useOpenedSystem(s.data?.code);
  return {
    area: a.data,
    system: s.data,
    error: a.error ?? s.error,
    retry: () => {
      if (a.error) void a.refetch();
      if (s.error) void s.refetch();
    },
  };
}

/** 영역 · 시스템 읽기 실패 — 범위 밖은 오류 화면(what = ‘<시스템> DDL’ · ‘<시스템> 산출물’, need는 화면마다 — 모델은 NEED_MODEL), 그 밖은 공통 처리 */
export function AreaFail({ error, onRetry, what, need = NEED_VIEW, retry404 = false }: { error: unknown; onRetry: () => void; what: string; need?: string; retry404?: boolean }) {
  // 서버가 돌려준 사용자 입력 시스템 코드가 있으면 &scope=<코드>(F-1260 · D-123 ⑤), 영역 거부는 코드 없이 빈 &scope= — 오류 화면이 범위 문구 + [마이페이지] · [홈으로](F-1769 · 목업 ddl.html 87 · outputs.html 101)
  if (error instanceof CatalogError && error.status === 403 && error.error.code === 'FORBIDDEN_SCOPE') return <Navigate to={forbiddenPath(need, what, deniedSystem(error.error) ?? '')} replace />;
  return <CatalogFail error={error} onRetry={onRetry} retry404={retry404} />;
}

export type AreaScreen = 'model' | 'std' | 'ddl' | 'out';

export function AreaCrumbs({ area, system }: { area: Area; system: System }) {
  const sysHref = `/system?system=${encodeURIComponent(system.code)}`;
  return (
    <nav className="crumbs" aria-label="경로">
      <Link id="crumb-sys" to={sysHref}>
        {system.name}
      </Link>
      <span className="sl" aria-hidden="true">
        /
      </span>
      <Link to={`${sysHref}#area-${encodeURIComponent(area.id)}`} title="시스템 홈 · 이 업무 영역">
        <span id="crumb-area">{area.name}</span>
      </Link>
      <span className="sl" aria-hidden="true">
        /
      </span>
    </nav>
  );
}

export function AreaNav({ area, here, snap, bad = 0 }: { area: Area; here: AreaScreen; snap: string | null; bad?: number }) {
  const a = encodeURIComponent(area.id);
  const sn = snap ? `&snap=${encodeURIComponent(snap)}` : '';
  const items: Array<[AreaScreen, string, string]> = [
    ['model', `/model?area=${a}${sn}`, '모델'],
    // 미준수가 있으면 표준 맞추기는 할 일 거르기로 · 숫자 배지(모델 화면 — 목업 app.js areaNavBad 1818 ~ 1822)
    ['std', `/standardize?area=${a}${bad ? '&f=todo' : ''}`, '표준 맞추기'],
    ['ddl', `/ddl?area=${a}${sn}`, 'DDL'],
    ['out', `/outputs?area=${a}${sn}`, '산출물'],
  ];
  return (
    <nav className="anav" aria-label={`${area.name} 화면`}>
      {items.map(([k, href, label]) => {
        const tip = k === 'std' ? `표준 맞추기${bad ? ` — 미준수 ${bad}건` : ''}${snap ? ' · 작업본 기준' : ''}` : label;
        return (
          <Link key={k} className={`anav-i${k === here ? ' on' : ''}`} to={href} aria-current={k === here ? 'page' : undefined} title={tip}>
            <span>{label}</span>
            {k === 'std' && bad > 0 && (
              <span className="anav-n" aria-hidden="true">
                {bad}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
