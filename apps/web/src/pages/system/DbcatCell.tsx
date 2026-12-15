/**
 * 시스템 홈 요약 ‘DB 카탈로그’ 칸(BH-system-075 · 05-c2 §7, 목업 system.html 36 · 122 ~ 124줄).
 * 운영 원천 최신 판 기준 ‘일치율 n%(확정본) · DB 준수(전체 사전) n% · <환경> 판 <일자>’ + [비교] · [준수], 14일 넘으면 ‘수집 n일 지남’.
 * 판 없음 ‘수집 없음 · DB 카탈로그에서 시작’, 원천 없음 ‘수집 원천 없음’. 볼 권한(dbcat.view)이 없으면 부르는 쪽이 칸을 그리지 않는다.
 */
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useApi } from '../../context';
import { CAT_DENIED, CatFetchError, catCellOf, isCatDenied } from './catLinks';

export function DbcatCell({ code }: { code: string }) {
  const api = useApi();
  const q = useQuery({
    queryKey: ['dbcat', 'summary', code],
    queryFn: async ({ signal }) => {
      const r = await api.call('dbcatGetSystemSummary', { path: { code }, signal });
      if (!r.ok) throw new CatFetchError(r.status, r.error.message);
      return r.data;
    },
    retry: false,
  });
  // 403은 캐시보다 먼저 — 한 번 성공한 뒤 재조회가 403이면 React Query가 이전 데이터를 유지하므로 data를 버린다(TP5207-01 수정 2)
  const denied = isCatDenied(q.error);
  const c = q.data && !denied ? catCellOf(code, q.data) : null;
  return (
    <>
      <dt id="k-cat-t" title="운영 원천의 최신 판 기준 — 일치율은 확정본과 비교, 준수율은 전체 사전(공통 + 기관) 기준">
        DB 카탈로그
      </dt>
      <dd id="k-cat">
        {!c ? (
          // 서버 403(볼 권한 회수 · 조회 범위 밖)은 일반 실패가 아니라 권한 안내 — 링크 없음(TP5207-01)
          <span className="muted">{denied ? CAT_DENIED : q.isError ? '불러오지 못함' : '—'}</span>
        ) : c.kind === 'nosrc' ? (
          <span className="muted">수집 원천 없음</span>
        ) : c.kind === 'nosnap' ? (
          <>
            <span className="muted">수집 없음</span> · <Link to={c.start}>DB 카탈로그에서 시작</Link>
          </>
        ) : (
          <>
            일치율 <b>{c.match}</b> · DB 준수(전체 사전) <b>{c.conform}</b> ·{' '}
            <span className="caption">
              {c.env} 판 {c.day}
              {c.staleDays != null ? (
                <>
                  {' '}
                  <span className="badge b-warning">수집 {c.staleDays}일 지남</span>
                </>
              ) : null}
            </span>{' '}
            · <Link to={c.matchHref}>비교</Link> · <Link to={c.conformHref}>준수</Link>
          </>
        )}
      </dd>
    </>
  );
}
