/**
 * 설정 › 기관 · 사업(T-P4-103)이 부르는 org 계약 — packages/api-client/contract/fragments/org.openapi.json(T-P4-101) 그대로 옮긴 얇은 타입 + 호출.
 * 102 병합 뒤 생성 타입(call(operationId))으로 바꾼다 — F-1355.
 * (지금은 org 조각이 앱 문서 · 생성물에 실리지 않아 api.request(메서드, 계약 경로)로 부른다 — 조정자 결정 2026-12-13.)
 * 조각과 경로 · 메서드 · 필수 칸이 같은지는 test/settings-org-api.test.ts가 조각 JSON을 읽어 본다.
 */
import type { ApiClient, ApiResult, ApprovalPolicy } from '@neodb/api-client';
import type { AdminRequestKind, AdminRequestStatus, AdminRequestValues, ProjectKind, Role } from '@neodb/domain';

/** 이 화면이 쓰는 org operation — operationId → 메서드 · 계약 경로(조각 paths 키 그대로) */
export const ORG_OPS = {
  orgGetInfo: { method: 'GET', url: '/api/v1/org/info' },
  orgUpdateInfo: { method: 'PUT', url: '/api/v1/org/info' },
  orgListProjects: { method: 'GET', url: '/api/v1/projects' },
  orgCreateProject: { method: 'POST', url: '/api/v1/projects' },
  orgUpdateProject: { method: 'PATCH', url: '/api/v1/projects/{id}' },
  orgGetProjectClosePlan: { method: 'GET', url: '/api/v1/projects/{id}/close-plan' },
  orgCloseProject: { method: 'POST', url: '/api/v1/projects/{id}/close' },
  orgListAdminRequests: { method: 'GET', url: '/api/v1/admin-requests' },
  orgWithdrawAdminRequest: { method: 'POST', url: '/api/v1/admin-requests/{id}/withdraw' },
  orgConfirmAdminRequest: { method: 'POST', url: '/api/v1/admin-requests/{id}/confirm' },
  orgRejectAdminRequest: { method: 'POST', url: '/api/v1/admin-requests/{id}/reject' },
  orgGetRoleImpact: { method: 'POST', url: '/api/v1/role-impact' },
} as const;
export type OrgOpId = keyof typeof ORG_OPS;

/* ---------- 조각 components.schemas ---------- */
export interface OrgInfoBody { name: string; dictName: string }
export interface OrgInfo extends OrgInfoBody { rev: number; updatedAt: string | null; updatedBy: string | null }
export interface ProjectCreate { name: string; vendor?: string; kind: ProjectKind; from: string; to: string; systems: string[] }
export interface Project {
  id: string; name: string; vendor: string; kind: ProjectKind; from: string; to: string; systems: string[];
  endedAt: string | null; endWhy: string | null; accounts: number; rev: number;
}
export interface ProjectPage { items: Project[]; nextCursor: string | null }
export interface ProjectUpdate { to: string }
export interface ProjectUpdateResult { project: Project; usersUpdated: number }
export interface PersonRef { id: string; name: string; kind: 'in' | 'out' | 'aud'; roles: Role[] }
export interface ProjectClosePlan {
  project: Project; stop: PersonRef[]; inner: PersonRef[];
  docs: Array<{ id: string; title: string; req: string }>;
  areas: Array<{ id: string; name: string; owner: string }>;
  batches: Array<{ id: string; file: string; by: string }>;
  heirs: PersonRef[];
}
export interface ProjectClose { pick: string[]; heir: string | null; why: string }
export interface ProjectCloseResult { project: Project; stopped: string[]; unlinked: string[]; docs: number; areas: number; batches: number; heir: string | null }
export interface AdminRequest {
  id: string; no: string; kind: AdminRequestKind; status: AdminRequestStatus; title: string;
  requester: string; requesterName: string; target: string | null; targetName: string | null;
  why: string; impact: string; before: AdminRequestValues; after: AdminRequestValues;
  createdAt: string; until: string; decidedAt: string | null; decidedBy: string | null; decidedByName: string | null;
  rejectWhy: string | null; rev: number; canConfirm: boolean; deny: string | null;
}
export interface AdminRequestPage { items: AdminRequest[]; nextCursor: string | null; waitMine: number }
/** 저장 응답에 더하는 칸 adminRequest(x-adds-to approvals ApprovalPolicy) */
export interface PendingAdminRequest { id: string; no: string; kind: 'policy_loosen' | 'role_grant' | 'role_widen'; until: string }
/** approvalsUpdatePolicy 응답 — 지금 적용된 정책 + 확인 대기로 간 부분(없으면 null) */
export type PolicySaved = ApprovalPolicy & { adminRequest?: PendingAdminRequest | null };

/** 영향 보기(T-P4-104) — RoleImpactRequest · RoleImpact */
export interface RoleImpactRequest { userId: string | null; roles: Role[]; systems: string[]; areas?: string[] }
export interface RoleImpact {
  activeOwners: number;
  confirm: { areas: string[]; roles: Role[]; systems: string[] } | null;
  confirmers: number;
  gate: 'ok' | 'boot' | 'confirm';
  lostDocs: string[];
  minus: string[];
  orphanDocs: string[];
  plus: string[];
  risky: string | null;
  systems: { after: string[]; before: string[] } | null;
}
export interface AdminRequestDecision { applied: boolean; request: AdminRequest }

/* ---------- 호출 ---------- */
type Opts = { path?: Record<string, string>; query?: Record<string, string | number | boolean | undefined>; body?: unknown; ifMatch?: string | number; idempotencyKey?: string; signal?: AbortSignal };
const req = <T>(api: ApiClient, id: OrgOpId, o: Opts = {}): Promise<ApiResult<T>> => api.request<T>(ORG_OPS[id].method, ORG_OPS[id].url, o);
const newKey = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export const orgApi = {
  getInfo: (api: ApiClient, signal?: AbortSignal) => req<OrgInfo>(api, 'orgGetInfo', { signal }),
  updateInfo: (api: ApiClient, body: OrgInfoBody, rev: number) => req<OrgInfo>(api, 'orgUpdateInfo', { body, ifMatch: rev }),
  listProjects: (api: ApiClient, signal?: AbortSignal) => req<ProjectPage>(api, 'orgListProjects', { query: { limit: 200 }, signal }),
  createProject: (api: ApiClient, body: ProjectCreate) => req<Project>(api, 'orgCreateProject', { body, idempotencyKey: newKey() }),
  updateProject: (api: ApiClient, id: string, body: ProjectUpdate, rev: number) => req<ProjectUpdateResult>(api, 'orgUpdateProject', { path: { id }, body, ifMatch: rev }),
  closePlan: (api: ApiClient, id: string) => req<ProjectClosePlan>(api, 'orgGetProjectClosePlan', { path: { id } }),
  closeProject: (api: ApiClient, id: string, body: ProjectClose, rev: number, key: string) => req<ProjectCloseResult>(api, 'orgCloseProject', { path: { id }, body, ifMatch: rev, idempotencyKey: key }),
  listAdminRequests: (api: ApiClient, signal?: AbortSignal) => req<AdminRequestPage>(api, 'orgListAdminRequests', { query: { status: 'wait', limit: 50 }, signal }),
  withdrawAdminRequest: (api: ApiClient, id: string, rev: number) => req<AdminRequest>(api, 'orgWithdrawAdminRequest', { path: { id }, ifMatch: rev }),
  /** 대기 중인 요청 한 쪽(사용자 패널 — 역할 부여 · 넓히기 · 이름 · 부서 수정) */
  waitingRequests: (api: ApiClient, cursor: string | null, signal?: AbortSignal) => req<AdminRequestPage>(api, 'orgListAdminRequests', { query: { status: 'wait', limit: 100, cursor: cursor ?? undefined }, signal }),
  confirmAdminRequest: (api: ApiClient, id: string, rev: number) => req<AdminRequestDecision>(api, 'orgConfirmAdminRequest', { path: { id }, ifMatch: rev }),
  rejectAdminRequest: (api: ApiClient, id: string, rev: number, why: string) => req<AdminRequestDecision>(api, 'orgRejectAdminRequest', { path: { id }, body: { why }, ifMatch: rev }),
  roleImpact: (api: ApiClient, body: RoleImpactRequest) => req<RoleImpact>(api, 'orgGetRoleImpact', { body }),
  newKey,
};
