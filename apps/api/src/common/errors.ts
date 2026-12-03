import { HttpException, HttpStatus } from '@nestjs/common';
import { ERRORS, apiError, type ErrorCode, type MessageParams } from '@neodb/domain';

/**
 * 오류 응답 하나의 모양 — { code, message, field?, detail? }(설계 §6).
 * message는 디자인 가이드 §11.2 형식: “{동작}하지 않았습니다. {원인}. {다음 행동}”
 * detail = 화면이 쓰는 추가 값(개인정보 · 내부 경로 금지 — 05 §1). 기존 호출(상태 · code · message · field)은 그대로 쓴다.
 */
export class AppError extends HttpException {
  constructor(status: HttpStatus, code: string, message: string, field?: string, detail?: unknown) {
    super({ code, message, ...(field ? { field } : {}), ...(detail !== undefined ? { detail } : {}) }, status);
  }
}

export const denied = (message: string) => new AppError(HttpStatus.FORBIDDEN, 'forbidden', message);
export const unauth = (message = '로그인이 필요합니다') => new AppError(HttpStatus.UNAUTHORIZED, 'unauthenticated', message);
export const bad = (code: string, message: string, field?: string) => new AppError(HttpStatus.BAD_REQUEST, code, message, field);

/** domain 오류 코드로 — 상태는 ERRORS[code].status, 문구는 apiError(domain errors.ts 93줄) 그대로 */
export function fail(code: ErrorCode, params?: MessageParams, extra: { field?: string; detail?: unknown } = {}): AppError {
  const e = apiError(code, params, extra);
  return new AppError(ERRORS[code].status, e.code, e.message, e.field, e.detail);
}
