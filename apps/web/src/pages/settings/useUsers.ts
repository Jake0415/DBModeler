/**
 * 사용자 목록 — iamListUsers를 nextCursor가 없을 때까지 불러 한 목록으로(목업은 페이지 없음 — 지시서 7번). 찾기 · 상태 거르기는 화면이 한다.
 * 권한(users)이 있을 때만 부른다(enabled) — 권한 없는 사람의 네트워크 탭에 403이 찍히지 않게(지시서 13번).
 * 실패는 IamQueryError(응답 그대로) — 화면이 session/iamError로 해석한다.
 */
import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { UserItem } from '@neodb/api-client';
import type { ApiError } from '@neodb/domain';
import { useApi } from '../../context';
import { ME_QUERY_KEY } from '../../session/SessionGate';
import { iamFailure, type IamAction, type IamFailure } from '../../session/iamError';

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
 * 실패 해석 + 공통 갈래 — session · stale이면 나(me)를 다시 읽는다(SessionGate가 로그인 · 새 권한으로 다시 그린다).
 * 돌려주는 값의 글을 화면이 보인다(session이면 글 없음).
 */
export function useIamFailure() {
  const qc = useQueryClient();
  return (r: { status: number; error: ApiError } | undefined, action: IamAction): IamFailure => {
    const f = iamFailure(r, action);
    if (f.kind === 'session' || f.kind === 'stale') void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    return f;
  };
}

/** 목록 실패의 글 — session · stale이면 한 번 나(me)를 다시 읽는다(그리는 동안이 아니라 효과에서) */
export function useListFailure(error: IamQueryError | null): IamFailure | null {
  const qc = useQueryClient();
  const f = error ? iamFailure(error, 'load') : null;
  const kind = f?.kind;
  useEffect(() => {
    if (kind === 'session' || kind === 'stale') void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
  }, [kind, error, qc]);
  return f;
}
