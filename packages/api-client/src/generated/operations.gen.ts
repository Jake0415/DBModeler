// 생성물 — 손으로 고치지 않는다. 다시 만들기: npm run api:generate -- <OpenAPI 문서 파일>
// 규칙: docs/arch/05-api-contract.md · 생성: @hey-api/openapi-ts(타입) + packages/api-client/src/codegen.ts(operations 표)

import type { ErrorCode } from '@neodb/domain';
import type { PermId } from '@neodb/rules';
import type { ApprovalsApproveData, ApprovalsApproveResponses, ApprovalsCreateData, ApprovalsCreateResponses, ApprovalsGetData, ApprovalsGetResponses, ApprovalsGetPolicyData, ApprovalsGetPolicyResponses, ApprovalsListData, ApprovalsListResponses, ApprovalsRejectData, ApprovalsRejectResponses, ApprovalsRejectItemsData, ApprovalsRejectItemsResponses, ApprovalsUpdatePolicyData, ApprovalsUpdatePolicyResponses, ApprovalsWithdrawData, ApprovalsWithdrawResponses, AreasCreateData, AreasCreateResponses, AreasGetData, AreasGetResponses, AreasListData, AreasListResponses, AreasUpdateInfoData, AreasUpdateInfoResponses, AuditLogListEventsData, AuditLogListEventsResponses, AuthChangePasswordData, AuthChangePasswordResponses, AuthGetMeData, AuthGetMeResponses, AuthLoginData, AuthLoginResponses, AuthLogoutData, AuthLogoutResponses, CatalogCreateSystemData, CatalogCreateSystemResponses, CatalogGetSystemData, CatalogGetSystemResponses, CatalogListSystemsData, CatalogListSystemsResponses, CatalogPreviewNamingData, CatalogPreviewNamingResponses, CatalogUpdateSystemData, CatalogUpdateSystemResponses, DictionaryCheckItemsData, DictionaryCheckItemsResponses, DictionaryGetItemData, DictionaryGetItemResponses, DictionaryListChangesData, DictionaryListChangesResponses, DictionaryListCommonEditionsData, DictionaryListCommonEditionsResponses, DictionarySearchItemsData, DictionarySearchItemsResponses, IamCreateUserData, IamCreateUserResponses, IamGetUserData, IamGetUserResponses, IamListUsersData, IamListUsersResponses, IamResetUserPasswordData, IamResetUserPasswordResponses, IamResumeUserData, IamResumeUserResponses, IamStopUserData, IamStopUserResponses, IamUnlockUserData, IamUnlockUserResponses, IamUpdateUserData, IamUpdateUserResponses, TypesGetSystemMapData, TypesGetSystemMapResponses, TypesUpdateSystemMapData, TypesUpdateSystemMapResponses } from './types.gen.js';

/** 권한 표시(x-perm) — 권한 id · 권한 id 배열(그중 하나면 됨, 서비스가 다시 판정) · 공개 · 로그인만 */
export type OperationPerm = PermId | readonly PermId[] | '@public' | '@session';

export interface OperationMeta {
  readonly method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'OPTIONS' | 'HEAD' | 'PATCH' | 'TRACE';
  readonly url: string;
  readonly perm: OperationPerm;
  /** 이 operation이 돌려줄 수 있는 오류 코드(x-errors) */
  readonly errors: readonly ErrorCode[];
}

/** operationId → 메서드 · 주소 · 권한 · 오류 코드 */
export const OPERATIONS = {
  approvalsApprove: { method: "POST", url: "/api/v1/approvals/{id}/approve", perm: ["appr.da", "appr.biz", "appr.final"], errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_REQUIRED_INPUT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "NOT_FOUND", "CONFLICT_STALE_REVISION", "CONFLICT_STATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  approvalsCreate: { method: "POST", url: "/api/v1/approvals", perm: "dict.request", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_REQUIRED_INPUT", "VALIDATION_REQUIRED_SELECT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "CONFLICT_STALE_REVISION", "CONFLICT_DUPLICATE", "CONFLICT_STATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  approvalsGet: { method: "GET", url: "/api/v1/approvals/{id}", perm: ["dict.view", "model.view"], errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "NOT_FOUND", "SERVER_INTERNAL"] },
  approvalsGetPolicy: { method: "GET", url: "/api/v1/approval-policy", perm: "settings", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "SERVER_INTERNAL"] },
  approvalsList: { method: "GET", url: "/api/v1/approvals", perm: ["dict.view", "model.view"], errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_FORMAT", "SERVER_INTERNAL"] },
  approvalsReject: { method: "POST", url: "/api/v1/approvals/{id}/reject", perm: ["appr.da", "appr.biz", "appr.final"], errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_REQUIRED_INPUT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "NOT_FOUND", "CONFLICT_STALE_REVISION", "CONFLICT_STATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  approvalsRejectItems: { method: "POST", url: "/api/v1/approvals/{id}/reject-items", perm: ["appr.da", "appr.final"], errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_REQUIRED_INPUT", "VALIDATION_REQUIRED_SELECT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "NOT_FOUND", "CONFLICT_STALE_REVISION", "CONFLICT_STATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  approvalsUpdatePolicy: { method: "PUT", url: "/api/v1/approval-policy", perm: "settings", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_REQUIRED_INPUT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "CONFLICT_STALE_REVISION", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  approvalsWithdraw: { method: "POST", url: "/api/v1/approvals/{id}/withdraw", perm: ["dict.request", "model.submit"], errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_REQUIRED_INPUT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "NOT_FOUND", "CONFLICT_STALE_REVISION", "CONFLICT_STATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  areasCreate: { method: "POST", url: "/api/v1/systems/{code}/areas", perm: "area.create", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_SCOPE", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_REQUIRED_INPUT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "NOT_FOUND", "CONFLICT_DUPLICATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  areasGet: { method: "GET", url: "/api/v1/areas/{areaId}", perm: "model.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "FORBIDDEN_SCOPE", "VALIDATION_MALFORMED", "NOT_FOUND", "SERVER_INTERNAL"] },
  areasList: { method: "GET", url: "/api/v1/systems/{code}/areas", perm: "model.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "FORBIDDEN_SCOPE", "VALIDATION_MALFORMED", "NOT_FOUND", "SERVER_INTERNAL"] },
  areasUpdateInfo: { method: "PATCH", url: "/api/v1/areas/{areaId}", perm: "area.info", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_SCOPE", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_REQUIRED_INPUT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "NOT_FOUND", "CONFLICT_STALE_REVISION", "CONFLICT_DUPLICATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  auditLogListEvents: { method: "GET", url: "/api/v1/audit/events", perm: "audit.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "VALIDATION_MALFORMED", "SERVER_INTERNAL"] },
  authChangePassword: { method: "POST", url: "/api/v1/auth/password", perm: "@session", errors: ["AUTH_REQUIRED", "AUTH_TEMP_PASSWORD_EXPIRED", "AUTH_PASSWORD_MISMATCH", "AUTH_PASSWORD_WEAK", "AUTH_PASSWORD_SAME", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_ORIGIN_MISMATCH", "VALIDATION_MALFORMED", "SERVER_INTERNAL"] },
  authGetMe: { method: "GET", url: "/api/v1/auth/me", perm: "@session", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SERVER_INTERNAL"] },
  authLogin: { method: "POST", url: "/api/v1/auth/login", perm: "@public", errors: ["AUTH_INVALID_CREDENTIALS", "AUTH_ACCOUNT_LOCKED", "AUTH_ACCOUNT_STOPPED", "AUTH_ACCOUNT_EXPIRED", "AUTH_TEMP_PASSWORD_EXPIRED", "SESSION_ORIGIN_MISMATCH", "VALIDATION_MALFORMED", "SERVER_INTERNAL"] },
  authLogout: { method: "POST", url: "/api/v1/auth/logout", perm: "@session", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_ORIGIN_MISMATCH", "VALIDATION_MALFORMED", "SERVER_INTERNAL"] },
  catalogCreateSystem: { method: "POST", url: "/api/v1/systems", perm: "settings", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_REQUIRED_INPUT", "VALIDATION_REQUIRED_SELECT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "CONFLICT_DUPLICATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  catalogGetSystem: { method: "GET", url: "/api/v1/systems/{code}", perm: "model.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "FORBIDDEN_SCOPE", "VALIDATION_MALFORMED", "NOT_FOUND", "SERVER_INTERNAL"] },
  catalogListSystems: { method: "GET", url: "/api/v1/systems", perm: "model.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "VALIDATION_MALFORMED", "SERVER_INTERNAL"] },
  catalogPreviewNaming: { method: "POST", url: "/api/v1/systems/{code}/naming-preview", perm: "model.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_SCOPE", "VALIDATION_REQUIRED_INPUT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "NOT_FOUND", "SERVER_INTERNAL"] },
  catalogUpdateSystem: { method: "PATCH", url: "/api/v1/systems/{code}", perm: "settings", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_REQUIRED_INPUT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "NOT_FOUND", "CONFLICT_STALE_REVISION", "CONFLICT_DUPLICATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  dictionaryCheckItems: { method: "POST", url: "/api/v1/dictionary/check", perm: "dict.request", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "SERVER_INTERNAL"] },
  dictionaryGetItem: { method: "GET", url: "/api/v1/dictionary/{kind}/{id}", perm: "dict.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "VALIDATION_FORMAT", "NOT_FOUND", "SERVER_INTERNAL"] },
  dictionaryListChanges: { method: "GET", url: "/api/v1/dictionary/changes", perm: "dict.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "VALIDATION_FORMAT", "SERVER_INTERNAL"] },
  dictionaryListCommonEditions: { method: "GET", url: "/api/v1/dictionary/common-editions", perm: "dict.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "SERVER_INTERNAL"] },
  dictionarySearchItems: { method: "GET", url: "/api/v1/dictionary/search", perm: "dict.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "SERVER_INTERNAL"] },
  iamCreateUser: { method: "POST", url: "/api/v1/users", perm: "users", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_REQUIRED_INPUT", "VALIDATION_REQUIRED_SELECT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "CONFLICT_DUPLICATE", "CONFLICT_STATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  iamGetUser: { method: "GET", url: "/api/v1/users/{id}", perm: "users", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "NOT_FOUND", "SERVER_INTERNAL"] },
  iamListUsers: { method: "GET", url: "/api/v1/users", perm: "users", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "VALIDATION_MALFORMED", "SERVER_INTERNAL"] },
  iamResetUserPassword: { method: "POST", url: "/api/v1/users/{id}/password-reset", perm: "users", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "FORBIDDEN_SELF_ROLE_CHANGE", "VALIDATION_MALFORMED", "NOT_FOUND", "CONFLICT_STATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  iamResumeUser: { method: "POST", url: "/api/v1/users/{id}/resume", perm: "users", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "FORBIDDEN_SELF_ROLE_CHANGE", "VALIDATION_MALFORMED", "NOT_FOUND", "CONFLICT_STATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  iamStopUser: { method: "POST", url: "/api/v1/users/{id}/stop", perm: "users", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "FORBIDDEN_SELF_ROLE_CHANGE", "VALIDATION_REQUIRED_INPUT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "NOT_FOUND", "CONFLICT_STATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  iamUnlockUser: { method: "POST", url: "/api/v1/users/{id}/unlock", perm: "users", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "FORBIDDEN_SELF_ROLE_CHANGE", "VALIDATION_MALFORMED", "NOT_FOUND", "CONFLICT_STATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  iamUpdateUser: { method: "PATCH", url: "/api/v1/users/{id}", perm: "users", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_STALE_PERMISSION", "FORBIDDEN_SELF_ROLE_CHANGE", "VALIDATION_REQUIRED_INPUT", "VALIDATION_REQUIRED_SELECT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "NOT_FOUND", "CONFLICT_DUPLICATE", "CONFLICT_STATE", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
  typesGetSystemMap: { method: "GET", url: "/api/v1/systems/{code}/type-map", perm: "model.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "FORBIDDEN_SCOPE", "VALIDATION_MALFORMED", "NOT_FOUND", "SERVER_INTERNAL"] },
  typesUpdateSystemMap: { method: "PUT", url: "/api/v1/systems/{code}/type-map", perm: "type.map", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "SESSION_ORIGIN_MISMATCH", "FORBIDDEN", "FORBIDDEN_SCOPE", "FORBIDDEN_STALE_PERMISSION", "VALIDATION_REQUIRED_INPUT", "VALIDATION_FORMAT", "VALIDATION_MALFORMED", "NOT_FOUND", "CONFLICT_STALE_REVISION", "SERVER_INTERNAL", "SERVER_AUDIT_FAILED"] },
} as const satisfies Record<string, OperationMeta>;

export type OperationId = keyof typeof OPERATIONS;

/** operationId → 요청(Data) · 응답(Responses, 상태 → 본문) 타입 */
export interface OperationTypes {
  approvalsApprove: { data: ApprovalsApproveData; responses: ApprovalsApproveResponses };
  approvalsCreate: { data: ApprovalsCreateData; responses: ApprovalsCreateResponses };
  approvalsGet: { data: ApprovalsGetData; responses: ApprovalsGetResponses };
  approvalsGetPolicy: { data: ApprovalsGetPolicyData; responses: ApprovalsGetPolicyResponses };
  approvalsList: { data: ApprovalsListData; responses: ApprovalsListResponses };
  approvalsReject: { data: ApprovalsRejectData; responses: ApprovalsRejectResponses };
  approvalsRejectItems: { data: ApprovalsRejectItemsData; responses: ApprovalsRejectItemsResponses };
  approvalsUpdatePolicy: { data: ApprovalsUpdatePolicyData; responses: ApprovalsUpdatePolicyResponses };
  approvalsWithdraw: { data: ApprovalsWithdrawData; responses: ApprovalsWithdrawResponses };
  areasCreate: { data: AreasCreateData; responses: AreasCreateResponses };
  areasGet: { data: AreasGetData; responses: AreasGetResponses };
  areasList: { data: AreasListData; responses: AreasListResponses };
  areasUpdateInfo: { data: AreasUpdateInfoData; responses: AreasUpdateInfoResponses };
  auditLogListEvents: { data: AuditLogListEventsData; responses: AuditLogListEventsResponses };
  authChangePassword: { data: AuthChangePasswordData; responses: AuthChangePasswordResponses };
  authGetMe: { data: AuthGetMeData; responses: AuthGetMeResponses };
  authLogin: { data: AuthLoginData; responses: AuthLoginResponses };
  authLogout: { data: AuthLogoutData; responses: AuthLogoutResponses };
  catalogCreateSystem: { data: CatalogCreateSystemData; responses: CatalogCreateSystemResponses };
  catalogGetSystem: { data: CatalogGetSystemData; responses: CatalogGetSystemResponses };
  catalogListSystems: { data: CatalogListSystemsData; responses: CatalogListSystemsResponses };
  catalogPreviewNaming: { data: CatalogPreviewNamingData; responses: CatalogPreviewNamingResponses };
  catalogUpdateSystem: { data: CatalogUpdateSystemData; responses: CatalogUpdateSystemResponses };
  dictionaryCheckItems: { data: DictionaryCheckItemsData; responses: DictionaryCheckItemsResponses };
  dictionaryGetItem: { data: DictionaryGetItemData; responses: DictionaryGetItemResponses };
  dictionaryListChanges: { data: DictionaryListChangesData; responses: DictionaryListChangesResponses };
  dictionaryListCommonEditions: { data: DictionaryListCommonEditionsData; responses: DictionaryListCommonEditionsResponses };
  dictionarySearchItems: { data: DictionarySearchItemsData; responses: DictionarySearchItemsResponses };
  iamCreateUser: { data: IamCreateUserData; responses: IamCreateUserResponses };
  iamGetUser: { data: IamGetUserData; responses: IamGetUserResponses };
  iamListUsers: { data: IamListUsersData; responses: IamListUsersResponses };
  iamResetUserPassword: { data: IamResetUserPasswordData; responses: IamResetUserPasswordResponses };
  iamResumeUser: { data: IamResumeUserData; responses: IamResumeUserResponses };
  iamStopUser: { data: IamStopUserData; responses: IamStopUserResponses };
  iamUnlockUser: { data: IamUnlockUserData; responses: IamUnlockUserResponses };
  iamUpdateUser: { data: IamUpdateUserData; responses: IamUpdateUserResponses };
  typesGetSystemMap: { data: TypesGetSystemMapData; responses: TypesGetSystemMapResponses };
  typesUpdateSystemMap: { data: TypesUpdateSystemMapData; responses: TypesUpdateSystemMapResponses };
}
