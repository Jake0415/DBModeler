import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { apiError, type ApiError } from '@neodb/domain';
import { AppError } from './errors.js';

/** 413 · 415는 domain에 맞는 코드가 없다 — VALIDATION_MALFORMED + 상태 유지 + 이 사유(판정 ④, 전용 코드는 계약 후속 F-177) */
const REASON_BY_STATUS: Record<number, string> = { 413: 'body_too_large', 415: 'unsupported_media_type' };

const statusOf = (err: unknown): number | undefined => {
  if (err instanceof HttpException) return err.getStatus();
  const s = (err as { statusCode?: unknown } | null)?.statusCode;
  return typeof s === 'number' ? s : undefined;
};

/**
 * 어떤 예외든 domain 오류 응답 하나로(F-138) — AppError는 그대로, 나머지는:
 * Fastify 본문 해석 오류(FST_ERR_CTP_*) · Nest 예외(없는 경로 404 등) · 그 밖의 4xx는 상태에 맞는 domain 코드,
 * 처리하지 못한 예외는 500 SERVER_INTERNAL — 원인(메시지 · 스택 · SQL)은 서버 로그에만 남기고 본문에 넣지 않는다.
 */
export function toDomainError(err: unknown, log?: Pick<Logger, 'error'>): { status: number; body: ApiError } {
  if (err instanceof AppError) return { status: err.getStatus(), body: err.getResponse() as ApiError };
  const status = statusOf(err);
  const reason = status === undefined ? undefined : REASON_BY_STATUS[status];
  if (status !== undefined && reason) return { status, body: apiError('VALIDATION_MALFORMED', undefined, { detail: { reason } }) };
  if (status === 404) return { status, body: apiError('NOT_FOUND') };
  // 깨진 JSON · 빈 JSON 본문(Fastify FST_ERR_CTP_*) 등 요청 쪽 잘못 — 상태는 그대로, 코드는 요청 형식 오류
  if (status !== undefined && status >= 400 && status < 500) return { status, body: apiError('VALIDATION_MALFORMED') };
  log?.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
  return { status: 500, body: apiError('SERVER_INTERNAL') };
}

/** 전역 예외 필터 — APP_FILTER로 등록(app.module.ts). 가드 · 컨트롤러 · 본문 해석 · 없는 경로 모두 여기를 지난다 */
@Catch()
export class DomainErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('Error');

  catch(err: unknown, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const { status, body } = toDomainError(err, this.log);
    if (reply.sent) return;
    void reply.status(status).send(body);
  }
}
