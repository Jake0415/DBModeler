// 생성물 — 손으로 고치지 않는다. 다시 만들기: npm run api:generate -- <OpenAPI 문서 파일>
// 규칙: docs/arch/05-api-contract.md · 생성: @hey-api/openapi-ts(타입) + packages/api-client/src/codegen.ts(operations 표)

export type { ApiError, AuthLoginData, AuthLoginError, AuthLoginErrors, AuthLoginResponse, AuthLoginResponses, ClientOptions, Cursor, DictionaryListTermsData, DictionaryListTermsError, DictionaryListTermsErrors, DictionaryListTermsResponse, DictionaryListTermsResponses, IdempotencyKey, IfMatch, Limit, LoginRequest, Me, Term, TermPage } from './types.gen.js';
