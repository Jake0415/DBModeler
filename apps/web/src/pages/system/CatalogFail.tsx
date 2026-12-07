/**
 * catalog 읽기 실패의 공통 처리 — 401 · 변경 전용 세션 · 403(조회 범위 밖 포함)은 SessionGate와 같은 갈래(session/authRedirect),
 * 404는 오류 화면, 그 밖은 §11.2 실패 문구 + [다시 시도](목업 L-6).
 */
import { Navigate, useLocation } from 'react-router';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { knownText } from './areaRules';
import { CatalogError } from './useCatalog';

export function CatalogFail({ error, onRetry, what = '불러오지 못했습니다' }: { error: unknown; onRetry: () => void; what?: string }) {
  const loc = useLocation();
  if (error instanceof CatalogError) {
    const to = authRedirect(error.status, error.error, safeReturnTo(loc.pathname + loc.search));
    if (to) return <Navigate to={to.to} state={to.state} replace />;
    if (error.status === 404) return <Navigate to="/error?code=404" replace />;
  }
  const text = failureSentence(what, error instanceof CatalogError && error.status < 500 ? knownText(error.error) : undefined);
  const [head, ...rest] = text.split('. ');
  return (
    <div className="caption muted u-tc u-p-24" role="alert">
      <span className="et">{head}</span>. {rest.join('. ')}{' '}
      <button className="btn sm ghost" type="button" onClick={onRetry}>
        다시 시도
      </button>
    </div>
  );
}
