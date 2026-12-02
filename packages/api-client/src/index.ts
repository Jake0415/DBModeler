/**
 * @neodb/api-client — OpenAPI 문서에서 생성한 타입 + 얇은 fetch 도우미.
 * 생성물(src/generated)은 `npm run api:generate -- <문서>`로만 바꾼다. 규칙: docs/arch/05-api-contract.md
 */
export * from './generated/index.js';
export * from './generated/operations.gen.js';
export * from './fetch.js';
export type { ApiError, ErrorCode } from '@neodb/domain';
