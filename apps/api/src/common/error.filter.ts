import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { DDL_LIMITS, apiError, type ApiError } from '@neodb/domain';
import { DDL_PASTE_NAME, isDdlUploadPath } from '../model-imports/ddl-body.js';
import { AppError } from './errors.js';

/** 413 · 415는 domain에 맞는 코드가 없다 — VALIDATION_MALFORMED + 상태 유지 + 이 사유(판정 ④, 전용 코드는 계약 후속 F-177) */
const REASON_BY_STATUS: Record<number, string> = { 413: 'body_too_large', 415: 'unsupported_media_type' };
/** VALIDATION_MALFORMED가 나갈 수 있는 상태 — 400 + 판정 ④의 413 · 415. OpenAPI 계약(routes.ts errorStatuses)이 같은 목록을 쓴다 */
export const MALFORMED_STATUSES: readonly number[] = [400, ...Object.keys(REASON_BY_STATUS).map(Number)];

/** 500 로그에 남기는 것 — 요청 id · 경로(질의 문자열 뺌). 그 밖의 요청 값은 넘기지 않는다 */
export interface ErrorLogCtx { reqId?: string; path?: string }
const SQLSTATE = /^[0-9A-Z]{5}$/;
/**
 * 로그에 그대로 남겨도 되는 오류 이름 — 내장 오류 · Drizzle · pg(node-postgres) · Nest가 쓰는 고정 이름만(TPF138-08).
 * 사용자 정의 예외 · cause의 name · 생성자 이름에는 값이 섞일 수 있어 목록 밖이면 'Error'로 남긴다.
 */
const KNOWN_ERROR_NAMES: ReadonlySet<string> = new Set([
  'Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'EvalError', 'URIError', 'AggregateError',
  'DrizzleQueryError', 'DrizzleError', 'TransactionRollbackError', 'DatabaseError', 'HttpException',
]);
const nameOf = (e: unknown) => {
  if (!(e instanceof Error)) return typeof e;
  const n = e.constructor?.name && e.constructor.name !== 'Error' ? e.constructor.name : e.name;
  return KNOWN_ERROR_NAMES.has(n) ? n : 'Error';
};
/**
 * 처리하지 못한 예외의 로그 한 줄 — 허용한 메타데이터만(TPF138-03): 오류 이름(cause 사슬의 이름들) · SQLSTATE · 요청 id · 경로.
 * 메시지 · 스택 · SQL 원문 · 바인딩 값(params) · cause의 메시지 · detail은 남기지 않는다 — Drizzle 오류의 메시지에는 바인딩 값(비밀번호 검증값 등)이 들어 있다.
 */
export function errorLogLine(err: unknown, ctx: ErrorLogCtx = {}): string {
  const names: string[] = [];
  let sqlstate: string | undefined;
  for (let e: unknown = err, depth = 0; e !== undefined && e !== null && depth < 8; depth++) {
    names.push(nameOf(e));
    const code = (e as { code?: unknown }).code;
    if (!sqlstate && typeof code === 'string' && SQLSTATE.test(code)) sqlstate = code;
    e = e instanceof Error ? e.cause : undefined;
  }
  return [`500 name=${names.join('<')}`, sqlstate && `sqlstate=${sqlstate}`, ctx.reqId && `reqId=${ctx.reqId}`, ctx.path && `path=${ctx.path}`].filter(Boolean).join(' ');
}

const statusOf = (err: unknown): number | undefined => {
  if (err instanceof HttpException) return err.getStatus();
  const s = (err as { statusCode?: unknown } | null)?.statusCode;
  return typeof s === 'number' ? s : undefined;
};

/**
 * 어떤 예외든 domain 오류 응답 하나로(F-138) — AppError는 코드 · 문구 그대로(5xx면 아래 요청 ID만 더한다), 나머지는:
 * Fastify 본문 해석 오류(FST_ERR_CTP_*) · Nest 예외(없는 경로 404 등) · 그 밖의 4xx는 상태에 맞는 domain 코드,
 * 처리하지 못한 예외는 500 SERVER_INTERNAL — 본문에는 아무 원인도 넣지 않고, 서버 로그에는 허용한 메타데이터만(errorLogLine) 남긴다.
 */
export function toDomainError(err: unknown, log?: Pick<Logger, 'error'>, ctx?: ErrorLogCtx): { status: number; body: ApiError & { requestId?: string } } {
  if (err instanceof AppError) {
    const status = err.getStatus();
    const body = err.getResponse() as ApiError;
    if (status < 500) return { status, body };
    // 5xx AppError(감사 실패 500 SERVER_AUDIT_FAILED · 준비 점검 503 SERVER_UNAVAILABLE 등, TP116F-01) — 로그 한 줄(코드 · 요청 id · 경로) + 본문 요청 ID.
    // 원본 응답 객체는 예외 인스턴스에 붙어 있어 고치지 않고 복사한다
    log?.error([`${status} code=${body.code}`, ctx?.reqId && `reqId=${ctx.reqId}`, ctx?.path && `path=${ctx.path}`].filter(Boolean).join(' '));
    return { status, body: withRequestId({ ...body }, ctx) };
  }
  const status = statusOf(err);
  // DDL 올리기 경로의 본문 한도 초과(TP5102-04) — 서비스의 sql 상한 초과와 같은 계약 코드(413 VALIDATION_FILE_TOO_LARGE). 본문을 읽지 못해 파일 이름은 붙여넣기 기본 이름
  if (status === 413 && isDdlUploadPath(ctx?.path)) {
    return { status, body: apiError('VALIDATION_FILE_TOO_LARGE', { file: DDL_PASTE_NAME }, { field: 'sql', detail: { maxBytes: DDL_LIMITS.maxBytes } }) };
  }
  const reason = status === undefined ? undefined : REASON_BY_STATUS[status];
  if (status !== undefined && reason) return { status, body: apiError('VALIDATION_MALFORMED', undefined, { detail: { reason } }) };
  if (status === 404) return { status, body: apiError('NOT_FOUND') };
  // 깨진 JSON · 빈 JSON 본문(Fastify FST_ERR_CTP_*) 등 요청 쪽 잘못 — 상태는 그대로, 코드는 요청 형식 오류
  if (status !== undefined && status >= 400 && status < 500) return { status, body: apiError('VALIDATION_MALFORMED') };
  log?.error(errorLogLine(err, ctx));
  return { status: 500, body: withRequestId(apiError('SERVER_INTERNAL'), ctx) };
}

/** 5xx 본문에만 요청 ID(T-P1-16f · TP116F-01) — 오류 화면의 ‘오류 ID’ · 문의용, 응답 머리 X-Request-Id와 같은 값. 4xx는 기존 계약 그대로(머리로만) */
function withRequestId(body: ApiError & { requestId?: string }, ctx?: ErrorLogCtx): ApiError & { requestId?: string } {
  if (ctx?.reqId) body.requestId = ctx.reqId;
  return body;
}

/** 전역 예외 필터 — APP_FILTER로 등록(app.module.ts). 가드 · 컨트롤러 · 본문 해석 · 없는 경로 모두 여기를 지난다 */
@Catch()
export class DomainErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('Error');

  catch(err: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const reply = http.getResponse<FastifyReply>();
    const req = http.getRequest?.<FastifyRequest | undefined>();
    const { status, body } = toDomainError(err, this.log, { reqId: req?.id, path: req?.url?.split('?')[0] });
    if (reply.sent) return;
    const retryAfter = (body.detail as { retryAfter?: number } | undefined)?.retryAfter;
    if (body.code === 'SERVER_UNAVAILABLE' && retryAfter != null) reply.header('Retry-After', String(retryAfter));
    void reply.status(status).send(body);
  }
}
