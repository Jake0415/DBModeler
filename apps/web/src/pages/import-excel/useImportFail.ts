/**
 * 가져오기 화면 공통 실패 처리 — 세션(401 · 임시 비밀번호)은 로그인으로, 권한 회수(FORBIDDEN_STALE_PERMISSION)는 domain 문구 토스트 + 나 다시 읽기,
 * 조회 403 · 쓰기 403 FORBIDDEN_SCOPE(범위 밖)는 공통 403 화면. 그 밖은 화면이 갈래를 정한다(false를 돌려줌).
 */
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import { formatMessage, type ApiError } from '@neodb/domain';
import { authRedirect, deniedSystem, forbiddenPath } from '../../session/authRedirect';
import { isPwChangeOnly } from '../../session/authError';
import { actorRefused } from '../../session/actor';
import { safeReturnTo } from '../../session/returnTo';
import { ME_QUERY_KEY } from '../../session/SessionGate';
import { useToast } from '../../shell/Toast';
import { IMPORT_NEED, IMPORT_WHAT } from './importRules';

export type Failed = { status: number; error: ApiError };

export function useImportFail() {
  const nav = useNavigate();
  const loc = useLocation();
  const toast = useToast();
  const qc = useQueryClient();
  /** 처리했으면 true. read = 조회 요청(403이면 403 화면) */
  return (r: Failed, read = false): boolean => {
    if (r.status === 401 || isPwChangeOnly(r.status, r.error) || (read && r.status === 403)) {
      const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search));
      void nav(to ? to.to : '/login', { replace: true, state: to?.state ?? null });
      return true;
    }
    // 행위자 거절 — 업무 409(잠김 · 상태 · 낡은 리비전)로 해석하지 않고 안내도 내지 않는다. 셸이 다시 확인 · 안내(TP3003-02)
    if (actorRefused(r)) return true;
    // 범위 밖(시스템 · 영역 열람 범위)은 쓰기도 공통 403 화면으로(TP2303-04)
    if (r.error.code === 'FORBIDDEN_SCOPE') {
      void nav(forbiddenPath(IMPORT_NEED, IMPORT_WHAT, deniedSystem(r.error)), { replace: true });
      return true;
    }
    if (r.error.code === 'FORBIDDEN_STALE_PERMISSION') {
      toast(formatMessage('error.permission.changed'), 'danger');
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      return true;
    }
    return false;
  };
}
