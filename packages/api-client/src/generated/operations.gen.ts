// 생성물 — 손으로 고치지 않는다. 다시 만들기: npm run api:generate -- <OpenAPI 문서 파일>
// 규칙: docs/arch/05-api-contract.md · 생성: @hey-api/openapi-ts(타입) + packages/api-client/src/codegen.ts(operations 표)

import type { ErrorCode } from '@neodb/domain';
import type { PermId } from '@neodb/rules';
import type { AuthLoginData, AuthLoginResponses, DictionaryListTermsData, DictionaryListTermsResponses } from './types.gen.js';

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
  authLogin: { method: "POST", url: "/api/v1/auth/login", perm: "@public", errors: ["VALIDATION_REQUIRED_INPUT", "AUTH_INVALID_CREDENTIALS", "AUTH_ACCOUNT_LOCKED", "AUTH_ACCOUNT_STOPPED", "AUTH_ACCOUNT_EXPIRED"] },
  dictionaryListTerms: { method: "GET", url: "/api/v1/dictionary/terms", perm: "dict.view", errors: ["AUTH_REQUIRED", "SESSION_EXPIRED", "FORBIDDEN", "VALIDATION_FORMAT"] },
} as const satisfies Record<string, OperationMeta>;

export type OperationId = keyof typeof OPERATIONS;

/** operationId → 요청(Data) · 응답(Responses, 상태 → 본문) 타입 */
export interface OperationTypes {
  authLogin: { data: AuthLoginData; responses: AuthLoginResponses };
  dictionaryListTerms: { data: DictionaryListTermsData; responses: DictionaryListTermsResponses };
}
