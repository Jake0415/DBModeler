/**
 * 데이터 타입 · 축약명(SC-19) 서버 부르기 — 계약 조각 datatypes.openapi.json의 생성 operation을 부른다.
 */
import { useContext } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { ApiClient, ApiResult, System, SystemTypeMap } from '@neodb/api-client';
import type { Dbms, LogicalType, TypeArg, TypeCreateBody, TypeImpactBody, TypeKind, TypeLogAct, TypeMap, TypeMoveBody, TypeRequestBody, TypeRequestState, TypeRule, TypeStatus, TypeStatusBody, TypeUpdateBody } from '@neodb/domain';
import type { TypeState } from '@neodb/rules';
import { MeContext, useApi } from '../../context';
import { useIdentityEpoch } from '../../session/sessionIdentity';
import { ListError } from '../dictionary/fail';
import { useSystems } from '../system/useCatalog';

/* ---------- 응답 모양(조각의 스키마 이름 그대로) ---------- */

export interface DataType {
  ab: string;
  name: string;
  arg: TypeArg;
  kind: TypeKind;
  dbms: Dbms | null;
  scope: string;
  scopeName: string | null;
  status: TypeStatus;
  phys: Partial<Record<Dbms, string>>;
  description: string;
  why: string;
  movedTo: string | null;
  rev: number;
  by: string;
  at: string;
  usage: { domains: number; attrs: number };
}
export interface TypeList {
  ver: number;
  partial: boolean;
  items: DataType[];
}
export interface TypeSystemState {
  code: string;
  name: string;
  dbms: Dbms;
  dbmsVersion: string;
  state: TypeState;
  rules: TypeRule[];
}
type Who = { id: string; name: string | null };
export interface TypeLogEntry {
  id: number;
  ver: number;
  act: TypeLogAct;
  abs: string[];
  target: string;
  why: string;
  at: string;
  by: Who;
}
export interface TypeDetail {
  type: DataType;
  systems: TypeSystemState[];
  domains: string[];
  direct: string[];
  directCount: number;
  terms: number;
  partial: boolean;
  log: TypeLogEntry[];
}
export interface TypeLogPage {
  ver: number;
  items: TypeLogEntry[];
  nextCursor: string | null;
}
export interface TypeRequest {
  id: string;
  rev: number;
  system: { code: string; name: string };
  phys: string;
  where: string;
  why: string;
  by: Who;
  at: string;
  state: TypeRequestState;
  ab: string | null;
  rejectWhy: string | null;
  doneBy: Who | null;
  doneAt: string | null;
  canHandle: boolean;
}
export interface TypeRequestList {
  items: TypeRequest[];
  open: number;
  total: number;
}
export interface TypeSaved {
  type: DataType;
  ver: number;
  noMap: string[];
  remapped: string[];
  request: TypeRequest | null;
}
export interface TypeMoved {
  from: string;
  type: DataType;
  ver: number;
  renames: Array<{ from: string; to: string }>;
  counts: { domains: number; terms: number; attrs: number };
}
export interface TypeImpact {
  ver: number;
  nextVer: number;
  systems: Array<{ code: string; name: string; blank: boolean }>;
  domains: string[];
  attrs: number;
  direct: number;
  terms: number;
  renames: Array<{ from: string; to: string }>;
  conflicts: string[];
  partial: boolean;
}

/** 서버 행 → 규칙이 받는 논리 타입 */
export function logicalOf(t: DataType): LogicalType {
  const o: LogicalType = { ab: t.ab, name: t.name, arg: t.arg, kind: t.kind, scope: t.scope, status: t.status, phys: t.phys, description: t.description };
  if (t.dbms) o.dbms = t.dbms;
  if (t.movedTo) o.movedTo = t.movedTo;
  return o;
}

/* ---------- 쓰기 ---------- */

const one = (ab: string) => ({ ab });
const sig = (signal?: AbortSignal) => (signal ? { signal } : {});
const match = (rev: number) => ({ 'If-Match': String(rev) });
export const typesPort = {
  list: (api: ApiClient, signal?: AbortSignal): Promise<ApiResult<TypeList>> => api.call('typesList', sig(signal)),
  detail: (api: ApiClient, ab: string, signal?: AbortSignal): Promise<ApiResult<TypeDetail>> => api.call('typesGet', { path: one(ab), ...sig(signal) }),
  log: (api: ApiClient, cursor: string | null, signal?: AbortSignal): Promise<ApiResult<TypeLogPage>> => api.call('typesListLog', { query: cursor ? { cursor } : {}, ...sig(signal) }),
  requests: (api: ApiClient, signal?: AbortSignal): Promise<ApiResult<TypeRequestList>> => api.call('typeRequestsList', sig(signal)),
  impact: (api: ApiClient, body: TypeImpactBody, signal?: AbortSignal): Promise<ApiResult<TypeImpact>> => api.call('typesPreviewImpact', { body, ...sig(signal) }),
  create: (api: ApiClient, body: TypeCreateBody, key: string): Promise<ApiResult<TypeSaved>> => api.call('typesCreate', { body, headers: { 'Idempotency-Key': key } }),
  update: (api: ApiClient, ab: string, body: TypeUpdateBody, rev: number): Promise<ApiResult<TypeSaved>> => api.call('typesUpdate', { path: one(ab), body, headers: match(rev) }),
  move: (api: ApiClient, ab: string, act: 'move' | 'promote', body: TypeMoveBody, rev: number): Promise<ApiResult<TypeMoved>> => api.call(act === 'move' ? 'typesMove' : 'typesPromote', { path: one(ab), body, headers: match(rev) }),
  status: (api: ApiClient, ab: string, body: TypeStatusBody, rev: number): Promise<ApiResult<TypeSaved>> => api.call('typesSetStatus', { path: one(ab), body, headers: match(rev) }),
  request: (api: ApiClient, body: TypeRequestBody, key: string): Promise<ApiResult<TypeRequest>> => api.call('typeRequestsCreate', { body, headers: { 'Idempotency-Key': key } }),
  reject: (api: ApiClient, id: string, body: { why: string }, rev: number): Promise<ApiResult<TypeRequest>> => api.call('typeRequestsReject', { path: { id }, body, headers: match(rev) }),
  /** 매핑 저장 — 계약(typesUpdateSystemMap)은 If-Match(rev)만 받는다(멱등 키 없음). 결과를 모르면 getMap으로 반영 여부를 먼저 확인한다(TP6403-RR1-02) */
  saveMap: (api: ApiClient, code: string, body: { rules: TypeMap; reason: string }, rev: number) => api.call('typesUpdateSystemMap', { path: { code }, body, headers: match(rev) }),
  getMap: (api: ApiClient, code: string) => api.call('typesGetSystemMap', { path: { code } }),
};

/* ---------- 읽기 ---------- */

/** 모든 열쇠의 머리 — 쓰기 뒤 한꺼번에 다시 읽는다. 계정 정체 epoch(D-056)를 넣어 앞 계정의 답을 쓰지 않는다 */
export const TYPES_KEY = ['types'] as const;
export const typesListKey = (epoch: number) => [...TYPES_KEY, 'list', epoch] as const;
const data = <T,>(r: ApiResult<T>): T => {
  if (!r.ok) throw new ListError(r.status, r.error);
  return r.data;
};
const base = { retry: false as const, refetchOnWindowFocus: false as const };

export function useTypes(enabled = true) {
  const api = useApi();
  const epoch = useIdentityEpoch();
  return useQuery<TypeList, ListError>({ ...base, enabled, queryKey: typesListKey(epoch), queryFn: async ({ signal }) => data(await typesPort.list(api, signal)) });
}
export function useTypeDetail(ab: string | null) {
  const api = useApi();
  const epoch = useIdentityEpoch();
  return useQuery<TypeDetail, ListError>({ ...base, enabled: !!ab, queryKey: [...TYPES_KEY, 'detail', epoch, ab], queryFn: async ({ signal }) => data(await typesPort.detail(api, ab!, signal)) });
}
export function useTypeRequests(enabled: boolean) {
  const api = useApi();
  const epoch = useIdentityEpoch();
  return useQuery<TypeRequestList, ListError>({ ...base, enabled, queryKey: [...TYPES_KEY, 'requests', epoch], queryFn: async ({ signal }) => data(await typesPort.requests(api, signal)) });
}
export function useTypeLog() {
  const api = useApi();
  const epoch = useIdentityEpoch();
  return useInfiniteQuery<TypeLogPage, ListError>({
    ...base,
    queryKey: [...TYPES_KEY, 'log', epoch],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => data(await typesPort.log(api, pageParam as string | null, signal)),
    getNextPageParam: (p) => p.nextCursor ?? undefined,
  });
}
/** 옮기기 창의 미리보기 — 새 축약명이 규칙에 맞을 때만(to = null이면 묻지 않는다) */
export function useMoveImpact(act: 'move' | 'promote', ab: string, to: string | null) {
  const api = useApi();
  const epoch = useIdentityEpoch();
  return useQuery<TypeImpact, ListError>({ ...base, enabled: !!to, queryKey: [...TYPES_KEY, 'impact', epoch, act, ab, to], queryFn: async ({ signal }) => data(await typesPort.impact(api, { act, ab, to: to! }, signal)) });
}
/** 쓰기 API 응답의 매핑 → 초안이 쓰는 모양 */
export const mapOf = (m: SystemTypeMap): { code: string; rev: number; rules: TypeMap } => ({ code: m.systemCode, rev: m.rev, rules: m.rules as TypeMap });

const NO_SYSTEMS: System[] = [];
/** 지금 시스템(목업 curSys) — 담당 시스템 가운데 첫 시스템, 없으면 목록의 첫 시스템(가져오기 화면과 같은 규칙). 시스템 목록 순서는 서버 그대로 */
export function useCurSystem(enabled = true): { systems: System[]; cur: System | undefined; ready: boolean; error: unknown; refetch: () => unknown } {
  const me = useContext(MeContext);
  const q = useSystems(enabled);
  const systems = q.data ?? NO_SYSTEMS;
  return { systems, cur: systems.find((s) => me?.systems.includes(s.code)) ?? systems[0], ready: !!q.data, error: q.data ? null : q.error, refetch: q.refetch };
}
