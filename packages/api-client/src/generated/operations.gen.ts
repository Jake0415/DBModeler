// 생성물 — 손으로 고치지 않는다. 다시 만들기: npm run api:generate -- <OpenAPI 문서 파일>
// 규칙: docs/arch/05-api-contract.md · 생성: @hey-api/openapi-ts(타입) + packages/api-client/src/codegen.ts(operations 표)

import type { ErrorCode } from '@neodb/domain';
import type { PermId } from '@neodb/rules';
import type { AuditLogListEventsData, AuditLogListEventsResponses, AuthChangePasswordData, AuthChangePasswordResponses, AuthGetMeData, AuthGetMeResponses, AuthLoginData, AuthLoginResponses, AuthLogoutData, AuthLogoutResponses, DictionaryGetItemData, DictionaryGetItemResponses, DictionaryListCommonEditionsData, DictionaryListCommonEditionsResponses, DictionarySearchItemsData, DictionarySearchItemsResponses, IamCreateUserData, IamCreateUserResponses, IamGetUserData, IamGetUserResponses, IamListUsersData, IamListUsersResponses, IamResetUserPasswordData, IamResetUserPasswordResponses, IamResumeUserData, IamResumeUserResponses, IamStopUserData, IamStopUserResponses, IamUnlockUserData, IamUnlockUserResponses, IamUpdateUserData, IamUpdateUserResponses } from './types.gen.js';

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
  auditLogListEvents: { method: "GET", url: "/api/v1/audit/events", perm: "audit.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "VALIDATION_MALFORMED", "SERVER_INTERNAL"] },
  authChangePassword: { method: "POST", url: "/api/v1/auth/password", perm: "@session", errors: ["AUTH_REQUIRED", "AUTH_TEMP_PASSWORD_EXPIRED", "AUTH_PASSWORD_MISMATCH", "AUTH_PASSWORD_WEAK", "AUTH_PASSWORD_SAME", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_ORIGIN_MISMATCH", "VALIDATION_MALFORMED", "SERVER_INTERNAL"] },
  authGetMe: { method: "GET", url: "/api/v1/auth/me", perm: "@session", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SERVER_INTERNAL"] },
  authLogin: { method: "POST", url: "/api/v1/auth/login", perm: "@public", errors: ["AUTH_INVALID_CREDENTIALS", "AUTH_ACCOUNT_LOCKED", "AUTH_ACCOUNT_STOPPED", "AUTH_ACCOUNT_EXPIRED", "AUTH_TEMP_PASSWORD_EXPIRED", "SESSION_ORIGIN_MISMATCH", "VALIDATION_MALFORMED", "SERVER_INTERNAL"] },
  authLogout: { method: "POST", url: "/api/v1/auth/logout", perm: "@session", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_ORIGIN_MISMATCH", "VALIDATION_MALFORMED", "SERVER_INTERNAL"] },
  dictionaryGetItem: { method: "GET", url: "/api/v1/dictionary/{kind}/{id}", perm: "dict.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "SESSION_REVOKED", "SESSION_PASSWORD_CHANGE_REQUIRED", "FORBIDDEN", "VALIDATION_FORMAT", "NOT_FOUND", "SERVER_INTERNAL"] },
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
} as const satisfies Record<string, OperationMeta>;

export type OperationId = keyof typeof OPERATIONS;

/** operationId → 요청(Data) · 응답(Responses, 상태 → 본문) 타입 */
export interface OperationTypes {
  auditLogListEvents: { data: AuditLogListEventsData; responses: AuditLogListEventsResponses };
  authChangePassword: { data: AuthChangePasswordData; responses: AuthChangePasswordResponses };
  authGetMe: { data: AuthGetMeData; responses: AuthGetMeResponses };
  authLogin: { data: AuthLoginData; responses: AuthLoginResponses };
  authLogout: { data: AuthLogoutData; responses: AuthLogoutResponses };
  dictionaryGetItem: { data: DictionaryGetItemData; responses: DictionaryGetItemResponses };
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
}
