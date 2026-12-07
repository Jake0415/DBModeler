import { type CallHandler, type ExecutionContext, Injectable, Logger, type NestInterceptor } from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { type Observable, catchError, from, mergeMap, of } from 'rxjs';
import { claimIdempotency, completeIdempotency, isValidIdempotencyKey, releaseIdempotency, requestFingerprint, type IdempotencyScope } from '@neodb/db';
import { operationIdOf } from '../openapi/operation-id.js';
import { type Db, InjectDb } from './db.provider.js';
import { fail } from './errors.js';

/**
 * 공용 멱등 키 인터셉터(T-P2-011 · F-324 · F-318, 05 §1 ‘재시도 한 번만’ · D-034 문제 1).
 *
 * 적용 대상 — **계약에 `Idempotency-Key` 머리 매개변수가 있는 operation만**: 핸들러의 `@ApiHeader({ name: 'Idempotency-Key', … })`
 * (OpenAPI 내보내기가 parameters로 옮기는 같은 메타데이터, 값은 계약 조각 OPS.*.params['Idempotency-Key'])를 읽는다. 하드코딩 목록 없음.
 *
 * 동작:
 * - 머리 없음 · 꼴이 틀림(1 ~ 128자 보이는 ASCII) → 400 VALIDATION_MALFORMED(field Idempotency-Key) — 계약이 필수일 때. 선택이면 없을 때 그냥 실행.
 * - 범위 = (로그인 사용자 id, operationId, 키). 지문 = SHA-256(메서드 + 경로 + 키 순서를 맞춘 본문).
 * - 같은 키 + 같은 지문 + 끝남 → 첫 응답 그대로(상태 코드 · 본문 · Location · ETag), 업무는 다시 실행하지 않는다.
 * - 같은 키 + 다른 지문(끝남) · 같은 키 처리 중 → 409 CONFLICT_DUPLICATE(detail.reason = idempotency_key_reused | idempotency_in_progress). 새 오류 코드 없음.
 * - 업무 실패(4xx · 5xx 예외)는 저장하지 않고 행을 지운다 → 같은 키로 다시 시도할 수 있다.
 *
 * 순서: 전역 가드(AppGuard — 세션 · 출처 · 권한) 뒤에 돈다(Nest 요청 수명 주기 — 가드 → 인터셉터). 권한 없는 요청은 키를 저장하기 전에 403.
 *
 * 트랜잭션 한계(packages/db idempotency.ts 머리 참고): 차지 · 끝남 기록은 업무 트랜잭션과 따로다. 업무 커밋 뒤 끝남 기록 전에 죽으면 행이 처리 중으로 남고,
 * staleMs(IDEMPOTENCY_STALE_SEC)가 지나면 다음 재시도가 다시 차지해 업무를 한 번 더 부른다 — 그때 중복 생성은 업무 고유 제약 409가 막는다.
 */

export const IDEMPOTENCY_HEADER = 'Idempotency-Key';
/**
 * @nestjs/swagger 메타데이터 키 — 핸들러의 @ApiHeader는 매개변수 목록(DECORATORS.API_PARAMETERS, in: 'header')에, 컨트롤러의 @ApiHeader는 머리 목록(DECORATORS.API_HEADERS)에 들어간다.
 * 시험이 라이브러리 값과 같은지 확인한다.
 */
export const SWAGGER_API_PARAMETERS = 'swagger/apiParameters';
export const SWAGGER_API_HEADERS = 'swagger/apiHeaders';

export interface IdempotencyConfig {
  /** 키 보관 기간(ms) — 05 §1 ‘BE 설정값’. IDEMPOTENCY_TTL_HOURS(기본 24) */
  ttlMs: number;
  /** 처리 중 행을 다시 차지할 수 있게 되는 시간(ms). IDEMPOTENCY_STALE_SEC(기본 60) */
  staleMs: number;
}

const positive = (raw: string | undefined, dflt: number): number => {
  const n = Number(raw);
  return raw !== undefined && raw.trim() !== '' && Number.isFinite(n) && n > 0 ? n : dflt;
};

/** 설정값 읽기 — 비었거나 0 이하 · 숫자가 아니면 기본값 */
export function idempotencyConfig(env: Record<string, string | undefined> = process.env): IdempotencyConfig {
  return { ttlMs: positive(env.IDEMPOTENCY_TTL_HOURS, 24) * 3_600_000, staleMs: positive(env.IDEMPOTENCY_STALE_SEC, 60) * 1_000 };
}

/** 핸들러의 계약 머리 중 Idempotency-Key — 없으면 null(적용 안 함). required는 계약 값(빠졌으면 OpenAPI 기본처럼 선택) */
export function idempotencySpec(reflector: Reflector, handler: object, controller?: object): { required: boolean } | null {
  type Param = { name?: string; in?: string; required?: boolean };
  const read = (k: string, t: object | undefined) => (t ? reflector.get<Param[] | undefined>(k, t as never) ?? [] : []);
  const headers = [...read(SWAGGER_API_PARAMETERS, handler).filter((x) => x.in === 'header'), ...read(SWAGGER_API_HEADERS, handler), ...read(SWAGGER_API_HEADERS, controller)];
  const h = headers.find((x) => x.name?.toLowerCase() === IDEMPOTENCY_HEADER.toLowerCase());
  return h ? { required: h.required === true } : null;
}

/** 다시 줄 응답 머리 — 생성 응답이 다는 것만 */
const REPLAY_HEADERS = ['location', 'etag'] as const;

const badKey = () => fail('VALIDATION_MALFORMED', undefined, { field: IDEMPOTENCY_HEADER });
const duplicate = (reason: 'idempotency_key_reused' | 'idempotency_in_progress') =>
  fail('CONFLICT_DUPLICATE', { label: '요청' }, { field: IDEMPOTENCY_HEADER, detail: { reason } });

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly log = new Logger('Idempotency');
  private readonly cfg = idempotencyConfig();

  constructor(private readonly reflector: Reflector, @InjectDb() private readonly db: Db) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle();
    const handler = ctx.getHandler();
    const spec = idempotencySpec(this.reflector, handler, ctx.getClass());
    if (!spec) return next.handle();

    const req = ctx.switchToHttp().getRequest<FastifyRequest>();
    const reply = ctx.switchToHttp().getResponse<FastifyReply>();
    const raw = req.headers[IDEMPOTENCY_HEADER.toLowerCase()];
    if (raw === undefined) {
      if (spec.required) throw badKey();
      return next.handle();
    }
    if (!isValidIdempotencyKey(raw)) throw badKey();
    const userId = req.session?.actor.id;
    if (!userId) return next.handle(); // 공개 operation — 범위를 정할 사용자가 없다(지금 계약에는 없음)

    const scope: IdempotencyScope = { userId, operationId: operationIdOf(ctx.getClass().name, handler.name), key: raw };
    const fingerprint = requestFingerprint({ method: req.method, path: req.url.split('?')[0] ?? req.url, body: req.body });
    const okStatus = this.reflector.get<number | undefined>(HTTP_CODE_METADATA, handler) ?? (req.method === 'POST' ? 201 : 200);

    return from(claimIdempotency(this.db, { ...scope, fingerprint, ...this.cfg })).pipe(
      mergeMap((claim) => {
        if (claim.kind === 'replay') {
          for (const [k, v] of Object.entries(claim.response.headers)) void reply.header(k, v);
          void reply.status(claim.response.status);
          return of(claim.response.body);
        }
        if (claim.kind === 'conflict') throw duplicate('idempotency_key_reused');
        if (claim.kind === 'in_progress') throw duplicate('idempotency_in_progress');
        return next.handle().pipe(
          mergeMap(async (body: unknown) => {
            const headers: Record<string, string> = {};
            for (const h of REPLAY_HEADERS) {
              const v = reply.getHeader(h);
              if (v !== undefined) headers[h] = String(v);
            }
            try {
              await completeIdempotency(this.db, { ...scope, fingerprint, response: { status: okStatus, body: body ?? null, headers } });
            } catch (e) {
              // 업무는 끝났다 — 응답은 그대로 준다. 행은 처리 중으로 남아 staleMs 뒤 다시 차지된다(머리 주석의 한계)
              this.log.warn(`멱등 키 끝남 기록 실패(${scope.operationId}): ${e instanceof Error ? e.message : String(e)}`);
            }
            return body;
          }),
          catchError(async (err: unknown) => {
            try { await releaseIdempotency(this.db, { ...scope, fingerprint }); }
            catch (e) { this.log.warn(`멱등 키 해제 실패(${scope.operationId}): ${e instanceof Error ? e.message : String(e)}`); }
            throw err;
          }),
        );
      }),
    );
  }
}
