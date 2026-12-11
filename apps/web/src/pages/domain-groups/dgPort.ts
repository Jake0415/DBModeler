/**
 * 도메인 그룹 · 분류 API(계약 조각 domain-groups.openapi.json).
 * 서버(T-P3-302)가 병합되기 전이라 생성 클라이언트(call)에 아직 없다 — 형과 주소를 조각 그대로 여기 둔다.
 * 302가 병합돼 생성물에 들어오면 이 파일의 형 · request를 생성물로 바꾼다.
 */
import type { ApiClient } from '@neodb/api-client';
import type { DomainGroupAct, DomainGroupStatus } from '@neodb/domain';

export type Src = 'common' | 'org';
export interface DomainClass {
  id: string;
  ver: number;
  src: Src;
  groupId: string;
  name: string;
  fw: string;
  description: string;
  status: DomainGroupStatus;
  domainCount: number;
  termCount: number;
  request: { doc: string | null; op: 'change' | 'retire' } | null;
}
export interface DomainGroup {
  id: string;
  rev: number;
  src: Src;
  name: string;
  description: string;
  status: DomainGroupStatus;
  domainCount: number;
  termCount: number;
  classes: DomainClass[];
  blocks: { edit: string | null; status: string | null; name: string | null };
}
export interface DomainClassPending {
  doc: string | null;
  groupId: string;
  name: string;
  fw: string;
  description: string;
}
export interface DomainGroupList {
  items: DomainGroup[];
  pending: DomainClassPending[];
}
export interface DomainRef {
  id: string;
  name: string;
}
interface Person {
  id: string;
  name: string | null;
}
export interface DomainGroupLogRow {
  at: string;
  act: DomainGroupAct;
  target: string;
  detail: Record<string, string[]>;
  why: string;
  by: Person;
}
export interface DomainGroupDetail {
  group: DomainGroup;
  domains: DomainRef[];
  log: DomainGroupLogRow[];
}
export interface DomainClassHistoryRow {
  ver: number | null;
  op: 'add' | 'change' | 'retire';
  doc: string;
  at: string;
  by: Person;
  why: string | null;
  diff: Array<{ field: 'name' | 'fw' | 'group' | 'description'; before: string; after: string }>;
}
export interface DomainClassDetail {
  class: DomainClass;
  group: { id: string; name: string; src: Src };
  domains: DomainRef[];
  terms: DomainRef[];
  history: DomainClassHistoryRow[];
}
export interface GroupBody {
  name: string;
  description: string;
  why: string;
}

const BASE = '/api/v1/domain-groups';
export const DG_KEY = ['domain-groups'] as const;

const sig = (signal?: AbortSignal) => (signal ? { signal } : {});
export const dgList = (api: ApiClient, signal?: AbortSignal) => api.request<DomainGroupList>('GET', BASE, sig(signal));
export const dgGroup = (api: ApiClient, id: string, signal?: AbortSignal) => api.request<DomainGroupDetail>('GET', `${BASE}/{id}`, { path: { id }, ...sig(signal) });
export const dgClass = (api: ApiClient, id: string, signal?: AbortSignal) => api.request<DomainClassDetail>('GET', '/api/v1/domain-classes/{id}', { path: { id }, ...sig(signal) });
export const dgCreate = (api: ApiClient, body: GroupBody, idempotencyKey: string) => api.request<DomainGroup>('POST', BASE, { body, idempotencyKey });
export const dgUpdate = (api: ApiClient, g: Pick<DomainGroup, 'id' | 'rev'>, body: GroupBody) => api.request<DomainGroup>('PATCH', `${BASE}/{id}`, { path: { id: g.id }, ifMatch: g.rev, body });
export const dgSetStatus = (api: ApiClient, g: Pick<DomainGroup, 'id' | 'rev'>, body: { status: DomainGroupStatus; why: string }) =>
  api.request<DomainGroup>('POST', `${BASE}/{id}/status`, { path: { id: g.id }, ifMatch: g.rev, body });
