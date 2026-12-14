/**
 * 마이페이지 서버 읽기(T-P4-203) — T-P4-201 계약 · T-P4-202 서버: 내 계정(iamGetMyAccount) · 결재 위임(iamGetMyDelegation) ·
 * 역할 · 시스템 변경 요청(orgGetMyRoleRequest) · 이름 · 부서 수정 요청(orgGetMyProfileRequest — 없으면 204 → null) ·
 * 내 연락처 · 표시 이름 · 접속 중인 세션 · 최근 로그인(T-P4-203b — iamGetMyProfile · iamGetMySessions · iamGetMyLogins).
 * 모두 세션만 있으면 열린다(@session). 401이면 세션 확인을 다시 한다.
 */
import { useEffect } from 'react';
import { useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import type { AdminRequest, ApiClient, ApiResult, ClientError, MyAccount, MyDelegationState, MyLogins, MyPermTable, MyProfile, MyRoleRequest, MySessions } from '@neodb/api-client';
import { useApi, useMeData } from '../../context';
import { actorRefused } from '../../session/actor';
import { failureSentence } from '../../session/failure';
import { ME_QUERY_KEY } from '../../session/sessionIdentity';
import { useToast } from '../../shell/Toast';

export class MyError extends Error {
  constructor(
    readonly status: number,
    readonly error: ClientError,
  ) {
    super(error.message);
  }
}

export const myKeys = {
  all: (id: string) => ['my', id] as const,
  account: (id: string) => ['my', id, 'account'] as const,
  deleg: (id: string) => ['my', id, 'deleg'] as const,
  role: (id: string) => ['my', id, 'role-request'] as const,
  prof: (id: string) => ['my', id, 'profile-request'] as const,
  perms: (id: string) => ['my', id, 'permissions'] as const,
  profile: (id: string) => ['my', id, 'profile'] as const,
  sessions: (id: string) => ['my', id, 'sessions'] as const,
  logins: (id: string) => ['my', id, 'logins'] as const,
};

function useMyQuery<T>(key: QueryKey, run: (api: ApiClient, signal: AbortSignal) => Promise<ApiResult<T>>, enabled = true, empty204 = false) {
  const api = useApi();
  const qc = useQueryClient();
  const q = useQuery<T | null, MyError>({
    queryKey: key,
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await run(api, signal);
      if (!r.ok) throw new MyError(r.status, r.error);
      return empty204 && r.status === 204 ? null : (r.data ?? null);
    },
  });
  useEffect(() => {
    if (q.error?.status === 401) void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
  }, [q.error, qc]);
  return q;
}

/**
 * 쓰기 실패 처리 — 행위자 거절은 셸이 안내, 401은 세션 확인, 409면 그 읽기를 다시 한다(목업 ‘화면을 새로 맞췄습니다’).
 * 4xx는 서버 문구(목업 문구 그대로 — ‘요청하지 않았습니다. 처리 중인 요청이 있습니다 — …’), 5xx · 네트워크는 head + 일시적 오류 안내.
 */
export function useFail() {
  const qc = useQueryClient();
  const toast = useToast();
  return (r: { status: number; error: ClientError }, head: string, again?: QueryKey): void => {
    if (actorRefused(r)) return;
    if (r.status === 401) return void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    if (again && r.status === 409) void qc.invalidateQueries({ queryKey: again });
    toast(r.status === 0 || r.status >= 500 ? failureSentence(head, r.error) : r.error.message, 'danger');
  };
}

export function useMyAccount() {
  const me = useMeData();
  return useMyQuery<MyAccount>(myKeys.account(me.id), (api, signal) => api.call('iamGetMyAccount', { signal }));
}
export function useMyDelegation(enabled: boolean) {
  const me = useMeData();
  return useMyQuery<MyDelegationState>(myKeys.deleg(me.id), (api, signal) => api.call('iamGetMyDelegation', { signal }), enabled);
}
export function useMyRoleRequest() {
  const me = useMeData();
  return useMyQuery<MyRoleRequest>(myKeys.role(me.id), (api, signal) => api.call('orgGetMyRoleRequest', { signal }));
}
export function useMyProfileRequest() {
  const me = useMeData();
  return useMyQuery<AdminRequest>(myKeys.prof(me.id), (api, signal) => api.call('orgGetMyProfileRequest', { signal }) as Promise<ApiResult<AdminRequest>>, true, true);
}
/** 내 권한표(iamGetMyPermissions — 열 · 칸 · 나는 서버 값 그대로, F-1444). 권한표를 펼칠 때만 읽는다 */
export function useMyPermissions(enabled: boolean) {
  const me = useMeData();
  return useMyQuery<MyPermTable>(myKeys.perms(me.id), (api, signal) => api.call('iamGetMyPermissions', { signal }), enabled);
}
/** 내 연락처 · 표시 이름(iamGetMyProfile — T-P4-203b) */
export function useMyProfile() {
  const me = useMeData();
  return useMyQuery<MyProfile>(myKeys.profile(me.id), (api, signal) => api.call('iamGetMyProfile', { signal }));
}
/** 접속 중인 세션(iamGetMySessions) · 최근 로그인(iamGetMyLogins) — 보안 탭을 열 때만 읽는다 */
export function useMySessions(enabled: boolean) {
  const me = useMeData();
  return useMyQuery<MySessions>(myKeys.sessions(me.id), (api, signal) => api.call('iamGetMySessions', { signal }), enabled);
}
export function useMyLogins(enabled: boolean) {
  const me = useMeData();
  return useMyQuery<MyLogins>(myKeys.logins(me.id), (api, signal) => api.call('iamGetMyLogins', { signal }), enabled);
}
