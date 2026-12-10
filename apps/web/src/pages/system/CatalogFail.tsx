/**
 * catalog 읽기 실패의 공통 처리 — 401 · 변경 전용 세션 · 403(조회 범위 밖 포함)은 SessionGate와 같은 갈래(session/authRedirect),
 * 404는 오류 화면, 그 밖은 §11.2 실패 문구 + [다시 시도](목업 L-6).
 * scope를 주면 403 FORBIDDEN_SCOPE는 그 need · what으로(주소로 연 범위 밖 시스템 · 영역 — app.js 990).
 */
import { Navigate, useLocation } from 'react-router';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { knownText } from './areaRules';
import { CatalogError } from './useCatalog';

/** 주소의 ?system= · ?area=가 조회 범위 밖일 때 공통 403의 필요한 것(app.js 990 · R-11) */
export const NEED_SCOPE = '이 시스템 조회 범위 — 외주 · 감리는 담당 시스템만';
/** 그때 대상 — 범위 밖 코드는 존재와 상관없이 403이라 화면은 이름을 모른다(존재 숨김 — 목업의 이름 없을 때 형 ‘이 시스템’) */
export const SCOPE_WHAT = '이 시스템';

export function CatalogFail({
  error,
  onRetry,
  what = '불러오지 못했습니다',
  scope,
  retry404 = false,
}: {
  error: unknown;
  onRetry: () => void;
  what?: string;
  scope?: { need: string; what: string };
  /** 404도 오류 화면 대신 실패 문구 + [다시 시도] — 앞서 읽은 목록의 대상이 그사이 지워진 경우(F-744: 시스템 목록 직후 그 시스템이 지워짐) */
  retry404?: boolean;
}) {
  const loc = useLocation();
  if (error instanceof CatalogError) {
    const to = authRedirect(error.status, error.error, safeReturnTo(loc.pathname + loc.search), scope && error.error.code === 'FORBIDDEN_SCOPE' ? scope : undefined);
    if (to) return <Navigate to={to.to} state={to.state} replace />;
    if (error.status === 404 && !retry404) return <Navigate to="/error?code=404" replace />;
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
