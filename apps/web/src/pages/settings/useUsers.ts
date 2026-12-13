/**
 * 사용자 목록 — iamListUsers를 nextCursor가 없을 때까지 불러 한 목록으로(목업은 페이지 없음 — 지시서 7번). 찾기 · 상태 거르기는 화면이 한다.
 * 권한(users)이 있을 때만 부른다(enabled) — 권한 없는 사람의 네트워크 탭에 403이 찍히지 않게(지시서 13번).
 * 실패는 IamQueryError(응답 그대로) — 화면이 session/iamError로 해석한다.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import type { UserItem } from '@neodb/api-client';
import type { ApiError } from '@neodb/domain';
import { useApi } from '../../context';
import { ME_QUERY_KEY } from '../../session/SessionGate';
import { iamFailure, type IamAction, type IamFailure } from '../../session/iamError';
import { isPwChangeOnly } from '../../session/authError';
import { authRedirect, withFrom } from '../../session/authRedirect';
import { safeReturnTo } from '../../session/returnTo';
import { exitState } from '../../session/sessionExit';

export const USERS_QUERY_KEY = ['iam', 'users'] as const;
const PAGE = 200;

export class IamQueryError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
  ) {
    super(error.message);
    this.name = 'IamQueryError';
  }
}

export function useAllUsers(enabled: boolean) {
  const api = useApi();
  return useQuery<UserItem[], IamQueryError>({
    queryKey: USERS_QUERY_KEY,
    enabled,
    retry: false,
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const all: UserItem[] = [];
      let cursor: string | null = null;
      for (;;) {
        const query: { limit: number; cursor?: string } = cursor ? { limit: PAGE, cursor } : { limit: PAGE };
        const r = await api.call('iamListUsers', { query, signal });
        if (!r.ok) throw new IamQueryError(r.status, r.error);
        all.push(...r.data.items);
        if (!r.data.nextCursor || r.data.nextCursor === cursor) return all;
        cursor = r.data.nextCursor;
      }
    },
  });
}

/**
 * 세션이 끝난 실패(상태 401 · 상태 403 + 변경 전용 코드)의 이동 — 그 화면에서 바로 로그인으로, 세션 종료 표지를 붙여(TP109-14).
 * 미저장 입력 확인(useBlocker)이 붙은 화면이 그대로 있는 채 이동하므로 표지가 예외 조건으로 실제 쓰인다(SessionGate가 화면을 지우기를 기다리지 않는다).
 * 나(me)는 다시 읽지 않고 낡음 표시만(refetchType none) — 로그인 화면이 성공 뒤 다시 읽는다.
 */
export function useSessionExit() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const loc = useLocation();
  const here = safeReturnTo(loc.pathname + loc.search + loc.hash);
  return useCallback(
    (r: { status: number; error: ApiError }) => {
      // 표지는 진짜 세션 끝(상태 401 · 상태 403 + 변경 전용 코드)에만 — 상태 · 코드가 어긋난 응답은 이동하지 않는다(TP109-19)
      if (r.status !== 401 && !isPwChangeOnly(r.status, r.error)) return;
      const to = authRedirect(r.status, r.error, here);
      void nav(to?.to ?? withFrom('/login', here), { replace: true, state: exitState(to?.state ?? null) });
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY, refetchType: 'none' });
    },
    [here, nav, qc],
  );
}

/**
 * 실패 해석 + 공통 갈래 — session이면 로그인으로(표지 이동), stale이면 나(me)를 다시 읽는다(SessionGate가 새 권한으로 다시 그린다).
 * 돌려주는 값의 글을 화면이 보인다(session이면 글 없음).
 */
export function useIamFailure() {
  const qc = useQueryClient();
  const exit = useSessionExit();
  return (r: { status: number; error: ApiError } | undefined, action: IamAction): IamFailure => {
    const f = iamFailure(r, action);
    if (f.kind === 'session' && r) exit(r);
    if (f.kind === 'stale') void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    return f;
  };
}

/** 목록 실패의 글 — session이면 로그인으로(표지 이동), stale이면 한 번 나(me)를 다시 읽는다(그리는 동안이 아니라 효과에서) */
export function useListFailure(error: IamQueryError | null): Exclude<IamFailure, { kind: 'actor' } | { kind: 'no_confirmer' }> | null {
  const qc = useQueryClient();
  // 실패 한 번에 한 번만 이동 — 주소가 바뀌어 이동 함수가 새로 만들어져도 다시 부르지 않게 최신 것을 ref로
  const exitNow = useSessionExit();
  const exit = useRef(exitNow);
  exit.current = exitNow;
  const raw = error ? iamFailure(error, 'load') : null;
  // 목록 조회(GET)는 행위자 확인 대상이 아니라 행위자 거절이 오지 않는다 — 와도 화면 안내는 셸 몫(TP3003-02)
  const f = raw?.kind === 'actor' || raw?.kind === 'no_confirmer' ? null : raw;
  const kind = f?.kind;
  useEffect(() => {
    if (kind === 'session' && error) exit.current(error);
    if (kind === 'stale') void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
  }, [kind, error, qc]);
  return f;
}
