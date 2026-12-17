import { type CallHandler, type ExecutionContext, Injectable, Logger, type NestInterceptor, SetMetadata } from '@nestjs/common';
import { ModuleRef, Reflector } from '@nestjs/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { type Observable, catchError, defer, finalize, from, mergeMap, of } from 'rxjs';
import type { Actor } from '@neodb/domain';
import {
  claimIdempotency, completeIdempotency, isValidIdempotencyKey, releaseIdempotency, requestFingerprint, touchIdempotency, type IdempotencyScope as KeyScope, type StoredResponse,
} from '@neodb/db';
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
 * - 업무 실패(4xx · 5xx 예외)와 실제 응답 상태가 2xx가 아닌 응답은 저장하지 않고 행을 지운다 → 같은 키로 다시 시도할 수 있다(TP2011-04).
 * - 지문에는 정규화한 쿼리도 넣는다 — 쿼리가 동작을 바꿀 수 있으므로 쿼리만 다른 재사용도 409(TP2011-03).
 *   계약 밖 쿼리도 넣는다(F-353 결정 — 지시서 추천 ‘계약 쿼리만’과 다름, 조정자 검토): ① 지금 Idempotency-Key가 있는 operation 중 계약 쿼리 매개변수가 있는 것이 없다 —
 *   ‘계약 쿼리만’은 곧 ‘쿼리를 보지 않음’이다. ② 핸들러가 @Query() 전체를 받는 경우 계약 밖 쿼리도 동작을 바꿀 수 있다. ③ 다른 URL의 요청에 저장된 응답을
 *   재생하는 것(조용한 오답)보다 409(새 키로 다시)가 안전하다. 정규화(키 · 값 순서)는 하므로 같은 쿼리를 순서만 바꿔 보낸 재시도는 재생한다(시험 [F-353]).
 *
 * 순서: 전역 가드(AppGuard — 세션 · 출처 · 권한) 뒤에 돈다(Nest 요청 수명 주기 — 가드 → 인터셉터). 권한 없는 요청은 키를 저장하기 전에 403.
 * 대상 범위(TP2011-01): 가드는 대상 없이 권한만 본다. 대상(시스템 등)이 있는 operation은 `@IdempotencyScope(검사)`로 서비스의 범위 검사를 등록하고,
 * 인터셉터가 **차지 · 재생 전에** 그 검사를 부른다 — 담당을 잃은 사용자가 같은 키로 저장된 성공 응답(201 · 본문)을 다시 받지 못한다(15-rbac.md 대상 범위).
 * 검사를 등록하지 않은 operation(대상 없음 — 시스템 등록)은 가드만으로 충분하다. 방식을 데코레이터로 고른 이유: 서비스마다 claim 순서를 지키는
 * 도우미를 부르게 하면 operation이 늘 때 빠뜨리기 쉽고, 데코레이터는 계약 머리(@ApiHeader) 옆에 붙어 한곳에서 보인다 — 검사 본문은 서비스 것을 그대로 부른다.
 *
 * 실행 중 보호(TP2011-02): 처리 중에는 staleMs/3마다 하트비트(touchIdempotency)로 claimed_at을 갱신한다 — 오래 걸려도 다시 차지되지 않는다.
 * 끝남 · 해제 · 하트비트는 차지 토큰이 같을 때만 적용된다.
 * 하트비트 수명 규칙(TP2011-R1-01 · R2-01) — **하트비트는 끝남 기록 또는 해제 promise가 끝났을 때만 멈춘다.** 성공 · 업무 실패 · 응답 처리 예외 ·
 * 구독 해제(클라이언트 끊김) · next.handle() 동기 예외 어느 경로든 settleOnce가 만든 한 함수만 부른다 — 이미 시작한 끝남 · 해제가 있으면
 * 그것이 끝난 뒤 하트비트를 끈다. 그사이 기록이 늦어도 같은 키는 다시 차지되지 않는다.
 * 업무가 끝나기 전(마무리 시작 전) 구독 해제는 해제하지 않고 하트비트만 끈다 — 행은 처리 중으로 남아 staleMs 뒤에만 다시 차지된다.
 * 즉시 재시도로 업무가 두 번 도는 것보다 그동안의 409(처리 중)가 낫다(조정자 판정, 멱등 키의 목적).
 * 처리 중 설정값에는 하한(MIN_STALE_MS)이 있다 — 더 작은 값은 하한으로 올리고 시작 시 경고한다(하트비트가 설정값 안에 세 번 돌 수 있게).
 *
 * 트랜잭션 한계(packages/db idempotency.ts 머리 참고): 차지 · 끝남 기록은 업무 트랜잭션과 따로다. 업무 커밋 뒤 끝남 기록 전에 죽으면 행이 처리 중으로 남고,
 * 하트비트가 끊긴 뒤 staleMs(IDEMPOTENCY_STALE_SEC)가 지나면 다음 재시도가 다시 차지해 업무를 한 번 더 부른다 — 그때 중복 생성은 업무 고유 제약 409가 막는다.
 * 고유 제약이 없는 생성(엑셀 일괄 묶음 올리기 — 매번 새 묶음)은 업무 트랜잭션 안에서 끝남을 기록한다(completeIdempotencyInTx — F-1545): 업무와 끝남이 한 커밋.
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
  /** 하트비트가 이만큼 끊긴 처리 중 행을 다시 차지할 수 있다(ms). IDEMPOTENCY_STALE_SEC(기본 60) */
  staleMs: number;
}

const positive = (raw: string | undefined, dflt: number): number => {
  const n = Number(raw);
  return raw !== undefined && raw.trim() !== '' && Number.isFinite(n) && n > 0 ? n : dflt;
};

/** 하트비트 최소 주기(ms) */
export const HEARTBEAT_MIN_MS = 50;
/**
 * 처리 중 설정값 하한(ms) — 하트비트(설정값의 1/3)가 최소 주기보다 넉넉하고, 첫 하트비트 전에 다시 차지되지 않게(TP2011-R1-01).
 * 하트비트 최소 주기 × 3(150ms)보다 크게 잡아 DB 갱신 지연도 견딘다. 더 작은 설정은 거부하지 않고 하한으로 올린다(설정 실수로 API가 뜨지 않는 것보다 낫다 · 경고 남김).
 */
export const MIN_STALE_MS = 500;
/** 하한을 적용한 처리 중 설정값 */
export const effectiveStaleMs = (staleMs: number): number => Math.max(MIN_STALE_MS, staleMs);

/** 설정값 읽기 — 비었거나 0 이하 · 숫자가 아니면 기본값, 처리 중 설정값은 하한(MIN_STALE_MS)으로 올림 */
export function idempotencyConfig(env: Record<string, string | undefined> = process.env): IdempotencyConfig {
  return { ttlMs: positive(env.IDEMPOTENCY_TTL_HOURS, 24) * 3_600_000, staleMs: effectiveStaleMs(positive(env.IDEMPOTENCY_STALE_SEC, 60) * 1_000) };
}

/** 핸들러의 계약 머리 중 Idempotency-Key — 없으면 null(적용 안 함). required는 계약 값(빠졌으면 OpenAPI 기본처럼 선택) */
export function idempotencySpec(reflector: Reflector, handler: object, controller?: object): { required: boolean } | null {
  type Param = { name?: string; in?: string; required?: boolean };
  const read = (k: string, t: object | undefined) => (t ? reflector.get<Param[] | undefined>(k, t as never) ?? [] : []);
  const headers = [...read(SWAGGER_API_PARAMETERS, handler).filter((x) => x.in === 'header'), ...read(SWAGGER_API_HEADERS, handler), ...read(SWAGGER_API_HEADERS, controller)];
  const h = headers.find((x) => x.name?.toLowerCase() === IDEMPOTENCY_HEADER.toLowerCase());
  return h ? { required: h.required === true } : null;
}

/** 하트비트 주기 — 하한을 적용한 처리 중 설정값의 1/3(설정값 안에 세 번 갱신, 최소 HEARTBEAT_MIN_MS 이상) */
export const heartbeatMs = (staleMs: number): number => Math.max(HEARTBEAT_MIN_MS, Math.floor(effectiveStaleMs(staleMs) / 3));

/** settleOnce가 돌려주는 마무리 함수 */
export interface Settle {
  /** 처음 넘긴 일(끝남 기록 · 해제)만 실행하고 끝나면(실패해도) 정리한다. 다시 부르면 같은 promise */
  (work: () => Promise<unknown>): Promise<void>;
  /** 마무리를 시작하지 않고 그만둔다 — 아직 시작 전이면 정리만 하고 이후 일은 실행하지 않는다. 이미 시작했으면 그 promise(끝난 뒤 정리) */
  abandon(): Promise<void>;
}

/**
 * 한 번만 실행하는 마무리(TP2011-R2-01) — 처음 부른 쪽이 넘긴 일(끝남 기록 · 해제)만 실행하고, 그 일이 끝나면 **실패해도** stop(하트비트 끄기)을 부른다.
 * 다시 부르면 넘긴 일은 무시하고 같은 promise를 돌려준다(이미 시작한 마무리를 기다린다). 돌려준 promise는 거부되지 않는다(실패는 onError로).
 */
export function settleOnce(stop: () => void, onError: (e: unknown) => void): Settle {
  let settled: Promise<void> | undefined;
  const settle = (work: () => Promise<unknown>): Promise<void> => (settled ??= (async () => {
    try { await work(); }
    catch (e) { onError(e); }
    finally { stop(); }
  })());
  settle.abandon = (): Promise<void> => (settled ??= (stop(), Promise.resolve()));
  return settle;
}

/** 저장할 응답 — 실제 응답 상태가 2xx일 때만(TP2011-04) */
export const storableStatus = (status: number): boolean => status >= 200 && status < 300;

/**
 * 대상 범위 검사 — 요청에서 대상(경로의 시스템 코드 등)을 꺼내 서비스의 범위 검사를 그대로 부른다. 범위 밖이면 그 오류(403 FORBIDDEN_SCOPE 등)를 던진다.
 * moduleRef로 서비스를 얻는다(데코레이터 인자에는 주입이 없다).
 */
export type IdempotencyScopeCheck = (c: { req: FastifyRequest; actor: Actor; moduleRef: ModuleRef }) => Promise<unknown>;
export const IDEMPOTENCY_SCOPE_CHECK = 'neodb:idempotencyScopeCheck';
/** 대상이 있는 멱등 operation에 — 인터셉터가 차지 · 재생 전에 부른다(TP2011-01) */
export const IdempotencyScope = (check: IdempotencyScopeCheck) => SetMetadata(IDEMPOTENCY_SCOPE_CHECK, check);
/** 핸들러에 등록한 범위 검사 — 없으면 undefined */
export const idempotencyScopeCheck = (reflector: Reflector, handler: object): IdempotencyScopeCheck | undefined =>
  reflector.get<IdempotencyScopeCheck | undefined>(IDEMPOTENCY_SCOPE_CHECK, handler as never);

/**
 * 재생 응답 다시 판정(F-724 · T-P3-005): 저장된 성공 본문을 돌려주기 전에 지금 호출자의 열람 판정을 다시 적용한다(예: 영역 만들기 — 그사이 model.view 범위가 좁아졌으면
 * 모델에서 나온 칸(ownerName 등)을 지금 판정대로 가린다). 범위 검사(@IdempotencyScope)는 ‘다시 받을 수 있나’, 이것은 ‘받는 본문의 칸’ — 둘 다 차지 · 재생 쪽에서.
 */
export type IdempotencyReplayFn = (c: { actor: Actor; moduleRef: ModuleRef; body: unknown }) => Promise<unknown>;
export const IDEMPOTENCY_REPLAY = 'neodb:idempotencyReplay';
export const IdempotencyReplay = (fn: IdempotencyReplayFn) => SetMetadata(IDEMPOTENCY_REPLAY, fn);

/**
 * 지문에 넣을 본문 — 순서가 뜻이 없는 목록을 정렬하는 등 ‘같은 본문’을 계약대로 맞출 때만 등록한다(T-P3-014a 완전히 지우기 — 항목 키 순서 무관).
 * 지문 계산에만 쓰고 핸들러가 받는 본문은 그대로다.
 */
export type IdempotencyBodyFn = (body: unknown) => unknown;
export const IDEMPOTENCY_BODY = 'neodb:idempotencyBody';
export const IdempotencyBody = (fn: IdempotencyBodyFn) => SetMetadata(IDEMPOTENCY_BODY, fn);

/** 다시 줄 응답 머리 — 생성 응답이 다는 것만 */
const REPLAY_HEADERS = ['location', 'etag'] as const;

const badKey = () => fail('VALIDATION_MALFORMED', undefined, { field: IDEMPOTENCY_HEADER });
/**
 * 키 없음 오류 코드(TP4303-06) — 계약 x-errors가 VALIDATION_REQUIRED_INPUT을 적은 operation(orgTestMail)은 키가 **없으면** 그 코드, 꼴이 틀리면 VALIDATION_MALFORMED.
 * 표시가 없는 operation은 예전처럼 없음 · 꼴 틀림 모두 VALIDATION_MALFORMED(F-324 · F-351 — 그 operation들의 계약 그대로).
 */
export const IDEMPOTENCY_MISSING = 'neodb:idempotencyMissing';
export const IdempotencyMissing = (code: 'VALIDATION_REQUIRED_INPUT') => SetMetadata(IDEMPOTENCY_MISSING, code);
const missingKey = (code: 'VALIDATION_REQUIRED_INPUT' | undefined) => (code ? fail(code, { label: IDEMPOTENCY_HEADER }, { field: IDEMPOTENCY_HEADER }) : badKey());
/** 요청 → 이 요청이 차지한 멱등 키(차지 토큰 포함). 요청 객체가 사라지면 같이 사라진다 */
const idemClaims = new WeakMap<object, KeyScope & { token: string }>();

/**
 * 업무 트랜잭션 안에서 끝남 기록(F-1545 · TP5003-04) — 업무 커밋과 같은 커밋에 그 키를 ‘끝남 + 응답’으로 남긴다. 그러면 업무 커밋 뒤 인터셉터의 끝남 기록 전에
 * 프로세스가 끝나도 처리 중 기록이 만료돼 같은 키로 업무가 한 번 더 도는 일이 없다(다음 재시도는 이 응답을 재생). 응답은 인터셉터가 저장할 것과 같아야 한다
 * (상태 · 본문 · Location · ETag). 키 없이 온 요청(선택 키)이면 아무것도 하지 않는다. 차지를 잃었으면(처리 중 만료 뒤 다른 시도가 차지) 409 처리 중 — 업무를 롤백한다.
 * 인터셉터의 끝남 기록은 그 뒤에 0행으로 지나간다(이미 끝남).
 */
export async function completeIdempotencyInTx(tx: Parameters<typeof completeIdempotency>[0], req: object, response: StoredResponse): Promise<void> {
  const own = idemClaims.get(req);
  if (!own) return;
  if (!(await completeIdempotency(tx, { ...own, response }))) throw duplicate('idempotency_in_progress');
}

const duplicate = (reason: 'idempotency_key_reused' | 'idempotency_in_progress') =>
  fail('CONFLICT_DUPLICATE', { label: '요청' }, { field: IDEMPOTENCY_HEADER, detail: { reason } });

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly log = new Logger('Idempotency');
  /** 설정값 — 시험이 처리 중 설정값을 줄여 장시간 실행을 재현할 수 있게 인스턴스 값으로 둔다 */
  readonly cfg: IdempotencyConfig = idempotencyConfig();

  constructor(private readonly reflector: Reflector, @InjectDb() private readonly db: Db, private readonly moduleRef: ModuleRef) {
    const raw = Number(process.env.IDEMPOTENCY_STALE_SEC) * 1_000;
    if (Number.isFinite(raw) && raw > 0 && raw < MIN_STALE_MS) {
      this.log.warn(`IDEMPOTENCY_STALE_SEC(${process.env.IDEMPOTENCY_STALE_SEC})가 하한보다 작아 ${MIN_STALE_MS / 1_000}초로 올립니다`);
    }
  }

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle();
    const handler = ctx.getHandler();
    const spec = idempotencySpec(this.reflector, handler, ctx.getClass());
    if (!spec) return next.handle();

    const req = ctx.switchToHttp().getRequest<FastifyRequest>();
    const reply = ctx.switchToHttp().getResponse<FastifyReply>();
    const raw = req.headers[IDEMPOTENCY_HEADER.toLowerCase()];
    if (raw === undefined) {
      if (spec.required) throw missingKey(this.reflector.get<'VALIDATION_REQUIRED_INPUT' | undefined>(IDEMPOTENCY_MISSING, handler as never));
      return next.handle();
    }
    if (!isValidIdempotencyKey(raw)) throw badKey();
    const actor = req.session?.actor;
    if (!actor) return next.handle(); // 공개 operation — 범위를 정할 사용자가 없다(지금 계약에는 없음)

    const scope: KeyScope = { userId: actor.id, operationId: operationIdOf(ctx.getClass().name, handler.name), key: raw };
    const q = req.url.indexOf('?');
    const bodyOf = this.reflector.get<IdempotencyBodyFn | undefined>(IDEMPOTENCY_BODY, handler as never);
    const fingerprint = requestFingerprint({ method: req.method, path: q < 0 ? req.url : req.url.slice(0, q), query: q < 0 ? '' : req.url.slice(q + 1), body: bodyOf ? bodyOf(req.body) : req.body });
    const scopeCheck = idempotencyScopeCheck(this.reflector, handler);
    const cfg = { ...this.cfg, staleMs: effectiveStaleMs(this.cfg.staleMs) }; // 시험이 인스턴스 값을 바꿔도 하한 적용

    const claimed = (async () => {
      if (scopeCheck) await scopeCheck({ req, actor, moduleRef: this.moduleRef }); // 대상 범위 밖이면 차지 · 재생 없이 그 오류(TP2011-01)
      return claimIdempotency(this.db, { ...scope, fingerprint, ...cfg });
    })();
    return from(claimed).pipe(
      mergeMap((claim) => {
        if (claim.kind === 'replay') {
          for (const [k, v] of Object.entries(claim.response.headers)) void reply.header(k, v);
          void reply.status(claim.response.status);
          const replay = this.reflector.get<IdempotencyReplayFn | undefined>(IDEMPOTENCY_REPLAY, handler as never);
          return replay ? from(replay({ actor, moduleRef: this.moduleRef, body: claim.response.body })) : of(claim.response.body);
        }
        if (claim.kind === 'conflict') throw duplicate('idempotency_key_reused');
        if (claim.kind === 'in_progress') throw duplicate('idempotency_in_progress');
        const own = { ...scope, token: claim.token };
        idemClaims.set(req, own); // 업무 트랜잭션 안 끝남 기록(completeIdempotencyInTx — F-1545)이 이 차지를 쓴다
        // 하트비트 — 처리 중인 동안 claimed_at 갱신(실행 중 다시 차지 방지 · TP2011-02). 끄는 곳은 settle 하나뿐(수명 규칙 · 머리 주석)
        const beat = setInterval(() => {
          touchIdempotency(this.db, own).catch((e: unknown) => this.log.warn(`멱등 키 하트비트 실패(${scope.operationId}): ${msg(e)}`));
        }, heartbeatMs(cfg.staleMs));
        beat.unref();
        const settle = settleOnce(() => clearInterval(beat), (e) => this.log.warn(`멱등 키 마무리 실패(${scope.operationId}): ${msg(e)}`));
        const release = () => settle(() => this.release(own));
        return defer(() => next.handle()).pipe( // defer — next.handle() 동기 예외도 아래 catchError(해제)로
          mergeMap(async (body: unknown) => {
            const response = this.storable(reply, body); // 머리 조회 예외는 catchError가 해제
            await settle(() => (response ? this.complete(own, response) : this.release(own)));
            return body;
          }),
          catchError(async (err: unknown) => {
            await release(); // 이미 끝남 · 해제가 시작됐으면 그것을 기다린다
            throw err;
          }),
          // 구독 해제 — 끝남 · 해제가 시작됐으면 그것이 끝난 뒤, 업무 진행 중이면 해제 없이 바로 하트비트를 끈다(행은 처리 중 · staleMs 뒤 재차지).
          // 정상 · 실패 경로에서는 이미 settle이 끝나 아무 일도 하지 않는다.
          finalize(() => { void settle.abandon(); }),
        );
      }),
    );
  }

  /**
   * 저장할 응답 — 실제 응답 상태가 2xx가 아니면 null(저장하지 않고 해제 · TP2011-04).
   * 실제 응답 상태: Nest는 인터셉터 전에 @HttpCode(없으면 POST 201)를 정하고, 핸들러가 바꿀 수 있다. 머리 조회 예외는 그대로 던진다(부르는 쪽이 해제).
   */
  private storable(reply: FastifyReply, body: unknown): StoredResponse | null {
    const status = reply.statusCode;
    if (!storableStatus(status)) return null;
    const headers: Record<string, string> = {};
    for (const h of REPLAY_HEADERS) {
      const v = reply.getHeader(h);
      if (v !== undefined) headers[h] = String(v);
    }
    return { status, body: body ?? null, headers };
  }

  private async complete(own: KeyScope & { token: string }, response: StoredResponse): Promise<void> {
    try {
      await completeIdempotency(this.db, { ...own, response });
    } catch (e) {
      // 업무는 끝났다 — 응답은 그대로 준다. 행은 처리 중으로 남아 staleMs 뒤 다시 차지된다(머리 주석의 한계)
      this.log.warn(`멱등 키 끝남 기록 실패(${own.operationId}): ${msg(e)}`);
    }
  }

  private async release(own: KeyScope & { token: string }): Promise<void> {
    try { await releaseIdempotency(this.db, own); }
    catch (e) { this.log.warn(`멱등 키 해제 실패(${own.operationId}): ${msg(e)}`); }
  }
}

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
