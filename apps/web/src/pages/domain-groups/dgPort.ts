/** 도메인 그룹 · 분류 API — 생성 클라이언트(@neodb/api-client)의 호출과 형 */
import type { ApiClient, DomainGroup, DomainGroupRequest, DomainGroupStatusRequest } from '@neodb/api-client';

export type { DomainClass, DomainClassDetail, DomainClassHistoryRow, DomainClassPending, DomainGroup, DomainGroupDetail, DomainGroupList, DomainGroupLogRow, DomainRef } from '@neodb/api-client';
export type GroupBody = DomainGroupRequest;

export const DG_KEY = ['domain-groups'] as const;

const sig = (signal?: AbortSignal) => (signal ? { signal } : {});
const rev = (g: Pick<DomainGroup, 'rev'>) => ({ 'If-Match': String(g.rev) });
export const dgList = (api: ApiClient, signal?: AbortSignal) => api.call('domainGroupsList', sig(signal));
export const dgGroup = (api: ApiClient, id: string, signal?: AbortSignal) => api.call('domainGroupsGet', { path: { id }, ...sig(signal) });
export const dgClass = (api: ApiClient, id: string, signal?: AbortSignal) => api.call('domainClassesGet', { path: { id }, ...sig(signal) });
export const dgCreate = (api: ApiClient, body: GroupBody, idempotencyKey: string) => api.call('domainGroupsCreate', { body, headers: { 'Idempotency-Key': idempotencyKey } });
export const dgUpdate = (api: ApiClient, g: Pick<DomainGroup, 'id' | 'rev'>, body: GroupBody) => api.call('domainGroupsUpdate', { path: { id: g.id }, headers: rev(g), body });
export const dgSetStatus = (api: ApiClient, g: Pick<DomainGroup, 'id' | 'rev'>, body: DomainGroupStatusRequest) => api.call('domainGroupsSetStatus', { path: { id: g.id }, headers: rev(g), body });
