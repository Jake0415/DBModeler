import { HttpException } from '@nestjs/common';
import { ERRORS, apiError, type ErrorCode, type MessageParams } from '@neodb/domain';

/**
 * 오류 응답 하나의 모양 — { code, message, field?, detail? }(설계 §6).
 * code는 domain 오류 코드만(ErrorCode — 소문자 문자열은 타입 오류다, F-138). message는 디자인 가이드 §11.2 형식.
 * detail = 화면이 쓰는 추가 값(개인정보 · 내부 경로 금지 — 05 §1).
 * 보통은 fail()로 만든다. 직접 만드는 것은 문구가 domain 문구와 다른 곳(가드의 권한 거부 — 판정 ② · F-177) · 상태를 그대로 두는 곳(413 · 415 — 판정 ④)뿐이다.
 */
export class AppError extends HttpException {
  constructor(status: number, code: ErrorCode, message: string, field?: string, detail?: unknown) {
    super({ code, message, ...(field ? { field } : {}), ...(detail !== undefined ? { detail } : {}) }, status);
  }
}

/** domain 오류 코드로 — 상태는 ERRORS[code].status, 문구는 apiError(domain messages.ts = 목업 글자) 그대로 */
export function fail(code: ErrorCode, params?: MessageParams, extra: { field?: string; detail?: unknown } = {}): AppError {
  const e = apiError(code, params, extra);
  return new AppError(ERRORS[code].status, e.code, e.message, e.field, e.detail);
}
