import { SetMetadata } from '@nestjs/common';
import type { ErrorCode } from '@neodb/domain';

export const ERRORS_META = 'neodb:errors';
/**
 * 핸들러가 직접 돌려줄 수 있는 domain 오류 코드 — OpenAPI x-errors · 오류 응답 칸의 원천(05 §1).
 * 가드에서 나는 코드(로그인 필요 · 출처 · 권한)는 가드 메타데이터에서 자동으로 더하므로 여기 적지 않는다.
 */
export const Errors = (...codes: ErrorCode[]) => SetMetadata(ERRORS_META, codes);
