import { Body, Controller, Get, Headers, HttpCode, Param, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiHeader, ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyReplay, IdempotencyScope, completeIdempotencyInTx } from '../common/idempotency.interceptor.js';
import { CODES_OPS as COPS } from '../dict/codes-contract.js';
import { DICT_BATCH_OPS as OPS } from './dict-batch-contract.js';
import { DictBatchFilesService, DictUploadReceiver, dictUploadOf, type FileOut } from './dict-batch-files.js';
import { DictBatchService } from './dict-batch.service.js';
import { dictReadiness } from './dict-readiness.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import type { WriteOrigin } from './dict-batch.sql.js';

const origin = (req: FastifyRequest): WriteOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
const withEtag = async <T,>(reply: FastifyReply, p: Promise<T>, rev: (x: T) => number): Promise<T> => {
  const r = await p;
  void reply.header('ETag', String(rev(r)));
  return r;
};
const sendFile = (reply: FastifyReply, f: FileOut) => {
  void reply.header('Content-Type', f.contentType).header('Content-Disposition', f.disposition);
  if (f.bytes !== null) void reply.header('Content-Length', String(f.bytes));
  if (f.baselineId) void reply.header('X-Baseline-Id', f.baselineId);
  return f.body;
};
/** 성공 응답 — 계약 조각 그대로(상태 · 설명 · 머리 · 본문 형식) */
const ok = (op: { ok: { status: number; description: string; content: unknown; headers?: unknown } }) =>
  ApiResponse({ status: op.ok.status, description: op.ok.description, content: op.ok.content as never, ...(op.ok.headers ? { headers: op.ok.headers as never } : {}) });
const TAG = ['dict-batches'];
const op = (o: { summary: string; description: string }) => ApiOperation({ tags: TAG, summary: o.summary, description: o.description });
const GET_ERR = ['NOT_FOUND', 'SESSION_ORIGIN_MISMATCH', 'FORBIDDEN_STALE_PERMISSION', 'VALIDATION_MALFORMED'] as const;
const WRITE_ERR = ['NOT_FOUND', 'FORBIDDEN_STALE_PERMISSION'] as const;

/**
 * 사전 엑셀 일괄(T-P3-103) — 계약 조각 packages/api-client/contract/fragments/dict-batch.openapi.json 그대로.
 * 권한(PERMS): 올리기 · 조회 · 매핑 · 가이드 · 버리기 · 편집용 내려받기 = dict.view, 보정 · 신청 · 다시 검증 · 바구니 = dict.request(자기 묶음),
 * 다른 사람 묶음은 excel.viewall(DA — 못 보면 404). 반영은 결재 경로(approvals). 가드(@Can) + 서비스 재검사(지금 DB 계정).
 */
@Controller()
export class DictBatchesController {
  constructor(private readonly svc: DictBatchService, private readonly files: DictBatchFilesService) {}

  @Can('dict.view')
  @UseGuards(DictUploadReceiver)
  @Errors(...WRITE_ERR, 'VALIDATION_FILE_TYPE', 'VALIDATION_FILE_TOO_LARGE', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'CONFLICT_DUPLICATE')
  @IdempotencyScope(({ actor, moduleRef }) => moduleRef.get(DictBatchFilesService, { strict: false }).assertScope(actor))
  @op(OPS.dictBatchesUpload)
  @ApiHeader(OPS.dictBatchesUpload.params['Idempotency-Key'])
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { $ref: '#/components/schemas/DictBatchUpload' } })
  @ok(OPS.dictBatchesUpload)
  @HttpCode(202)
  @Post('dict-batches')
  upload(@CurrentActor() me: Actor, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    // 멱등 키 끝남 기록을 묶음과 같은 커밋에(F-1545) — 저장 응답 = 202 · 본문 · ETag(withEtag와 같은 값)
    const done = (tx: Parameters<typeof completeIdempotencyInTx>[0], d: { rev: number }) => completeIdempotencyInTx(tx, req, { status: 202, body: d, headers: { etag: String(d.rev) } });
    return withEtag(reply, this.files.upload(me, dictUploadOf(req), origin(req), undefined, done), (r) => r.rev);
  }

  @Can('dict.view')
  @Errors(...GET_ERR)
  @op(OPS.dictBatchesList)
  @ApiQuery(OPS.dictBatchesList.params.who)
  @ApiQuery(OPS.dictBatchesList.params.kind)
  @ApiQuery(OPS.dictBatchesList.params.cursor)
  @ApiQuery(OPS.dictBatchesList.params.limit)
  @ok(OPS.dictBatchesList)
  @Get('dict-batches')
  list(@CurrentActor() me: Actor, @Query() q: Record<string, unknown>) {
    return this.svc.list(me, q ?? {});
  }

  @Can('dict.view')
  @Errors(...GET_ERR)
  @op(OPS.dictBatchesGet)
  @ApiParam(OPS.dictBatchesGet.params.id)
  @ok(OPS.dictBatchesGet)
  @Get('dict-batches/:id')
  get(@CurrentActor() me: Actor, @Param('id') id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.get(me, id), (r) => r.batch.rev);
  }

  @Can('dict.view')
  @Errors(...GET_ERR)
  @op(OPS.dictBatchesListRows)
  @ApiParam(OPS.dictBatchesListRows.params.id)
  @ApiQuery(OPS.dictBatchesListRows.params.st)
  @ApiQuery(OPS.dictBatchesListRows.params.q)
  @ApiQuery(OPS.dictBatchesListRows.params.cursor)
  @ApiQuery(OPS.dictBatchesListRows.params.limit)
  @ok(OPS.dictBatchesListRows)
  @Get('dict-batches/:id/rows')
  listRows(@CurrentActor() me: Actor, @Param('id') id: string, @Query() q: Record<string, unknown>) {
    return this.svc.listRows(me, id, q ?? {});
  }

  @Can('dict.view')
  @Errors(...WRITE_ERR, 'VALIDATION_FORMAT', 'CONFLICT_STATE', 'CONFLICT_STALE_REVISION')
  @op(OPS.dictBatchesUpdateMapping)
  @ApiParam(OPS.dictBatchesUpdateMapping.params.id)
  @ApiHeader(OPS.dictBatchesUpdateMapping.params['If-Match'])
  @ApiBody({ schema: { $ref: '#/components/schemas/DictBatchMapping' } })
  @ok(OPS.dictBatchesUpdateMapping)
  @HttpCode(202)
  @Put('dict-batches/:id/mapping')
  updateMapping(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.updateMapping(me, id, ifMatch, body, origin(req)), (r) => r.rev);
  }

  @Can('dict.request')
  @Errors(...WRITE_ERR, 'VALIDATION_FORMAT', 'CONFLICT_STATE', 'CONFLICT_STALE_REVISION')
  @op(OPS.dictBatchesFix)
  @ApiParam(OPS.dictBatchesFix.params.id)
  @ApiHeader(OPS.dictBatchesFix.params['If-Match'])
  @ApiBody({ schema: { $ref: '#/components/schemas/DictBatchFixes' } })
  @ok(OPS.dictBatchesFix)
  @HttpCode(200)
  @Post('dict-batches/:id/fixes')
  fix(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.fix(me, id, ifMatch, body, origin(req)), (r) => r.rev);
  }

  @Can('dict.view')
  @Errors(...GET_ERR)
  @op(OPS.dictBatchesGetPlan)
  @ApiParam(OPS.dictBatchesGetPlan.params.id)
  @ok(OPS.dictBatchesGetPlan)
  @Get('dict-batches/:id/plan')
  getPlan(@CurrentActor() me: Actor, @Param('id') id: string) {
    return this.svc.getPlan(me, id);
  }

  @Can('dict.request')
  @Errors(...WRITE_ERR, 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'CONFLICT_STATE', 'CONFLICT_STALE_REVISION', 'CONFLICT_DUPLICATE', 'DICT_BATCH_CHANGED')
  @IdempotencyScope(async ({ actor, moduleRef }) => { await moduleRef.get(DictBatchFilesService, { strict: false }).assertScope(actor, ['dict.request']); })
  // 저장된 201을 주기 전에 지금 열람권(묶음 · 문서 · 고친 코드)을 다시 본다(TP3055-03)
  @IdempotencyReplay(({ actor, moduleRef, body }) => moduleRef.get(DictBatchService, { strict: false }).replaySubmitted(actor, body))
  @op(OPS.dictBatchesSubmit)
  @ApiParam(OPS.dictBatchesSubmit.params.id)
  @ApiHeader(OPS.dictBatchesSubmit.params['If-Match'])
  @ApiHeader(OPS.dictBatchesSubmit.params['Idempotency-Key'])
  @ApiBody({ schema: { $ref: '#/components/schemas/DictBatchSubmit' } })
  @ok(OPS.dictBatchesSubmit)
  // 409 DICT_BATCH_CHANGED detail(겹친 신청 overlap — iam-users 조각 DictBatchOverlap x-adds-to, TP5002-06)
  @ApiResponse({ status: 409, description: '충돌', schema: { $ref: '#/components/schemas/DictBatchSubmitConflict' } })
  @HttpCode(201)
  @Post('dict-batches/:id/submit')
  submit(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.submit(me, id, ifMatch, body, origin(req)), (r) => r.batch.rev);
  }

  @Can('dict.request')
  @Errors(...WRITE_ERR, 'CONFLICT_STATE', 'CONFLICT_STALE_REVISION', 'CONFLICT_DUPLICATE')
  @IdempotencyScope(async ({ actor, moduleRef }) => { await moduleRef.get(DictBatchFilesService, { strict: false }).assertScope(actor, ['dict.request']); })
  @op(OPS.dictBatchesRevalidate)
  @ApiParam(OPS.dictBatchesRevalidate.params.id)
  @ApiHeader(OPS.dictBatchesRevalidate.params['If-Match'])
  @ApiHeader(OPS.dictBatchesRevalidate.params['Idempotency-Key'])
  @ApiBody({ schema: { $ref: '#/components/schemas/DictBatchRevalidate' } })
  @ok(OPS.dictBatchesRevalidate)
  @HttpCode(202)
  @Post('dict-batches/:id/revalidate')
  revalidate(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.revalidate(me, id, ifMatch, body, origin(req)), (r) => r.rev);
  }

  // 왕복 확인(T-P3-902) — 계약 조각 codes.openapi.json
  @Can('dict.request')
  @Errors(...WRITE_ERR, 'CONFLICT_STATE', 'CONFLICT_DUPLICATE')
  @IdempotencyScope(async ({ actor, moduleRef }) => { await moduleRef.get(DictBatchFilesService, { strict: false }).assertScope(actor, ['dict.request']); })
  @IdempotencyReplay(({ actor, moduleRef, body }) => moduleRef.get(DictBatchService, { strict: false }).replayVerify(actor, body))
  @op(COPS.dictBatchesVerify)
  @ApiParam(COPS.dictBatchesVerify.params.id)
  @ApiHeader(COPS.dictBatchesVerify.params['Idempotency-Key'])
  @ok(COPS.dictBatchesVerify)
  @HttpCode(200)
  @Post('dict-batches/:id/verify')
  verify(@CurrentActor() me: Actor, @Param('id') id: string, @Req() req: FastifyRequest) {
    return this.svc.verify(me, id, origin(req));
  }

  @Can('dict.request')
  @Errors(...WRITE_ERR, 'CONFLICT_STATE', 'CONFLICT_STALE_REVISION')
  @op(OPS.dictBatchesMarkBasket)
  @ApiParam(OPS.dictBatchesMarkBasket.params.id)
  @ApiHeader(OPS.dictBatchesMarkBasket.params['If-Match'])
  @ApiBody({ schema: { $ref: '#/components/schemas/DictBatchBasket' } })
  @ok(OPS.dictBatchesMarkBasket)
  @HttpCode(200)
  @Post('dict-batches/:id/basket')
  markBasket(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.markBasket(me, id, ifMatch, body, origin(req)), (r) => r.rev);
  }

  @Can('dict.view')
  @Errors(...WRITE_ERR, 'CONFLICT_STATE', 'CONFLICT_STALE_REVISION')
  @op(OPS.dictBatchesDiscard)
  @ApiParam(OPS.dictBatchesDiscard.params.id)
  @ApiHeader(OPS.dictBatchesDiscard.params['If-Match'])
  @ok(OPS.dictBatchesDiscard)
  @HttpCode(200)
  @Post('dict-batches/:id/discard')
  discard(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.discard(me, id, ifMatch, origin(req)), (r) => r.rev);
  }

  @Can('dict.view')
  @Errors(...GET_ERR, 'CONFLICT_STATE')
  @op(OPS.dictBatchesDownload)
  @ApiParam(OPS.dictBatchesDownload.params.id)
  @ApiParam(OPS.dictBatchesDownload.params.variant)
  @ok(OPS.dictBatchesDownload)
  @Get('dict-batches/:id/files/:variant')
  async download(@CurrentActor() me: Actor, @Param('id') id: string, @Param('variant') variant: string, @Res({ passthrough: true }) reply: FastifyReply) {
    return sendFile(reply, await this.files.download(me, id, variant));
  }
}

/** 편집용 내려받기(07 E1) — operationId dictExportsCreate(모듈 dictExports) */
@Controller()
export class DictExportsController {
  constructor(private readonly files: DictBatchFilesService) {}

  @Can('dict.view')
  @Errors(...WRITE_ERR, 'VALIDATION_FORMAT')
  @op(OPS.dictExportsCreate)
  @ApiBody({ schema: { $ref: '#/components/schemas/DictExportRequest' } })
  @ok(OPS.dictExportsCreate)
  @HttpCode(200)
  @Post('dict-exports')
  async create(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return sendFile(reply, await this.files.createExport(me, body, origin(req)));
  }
}

/** 사전 준비도(T-P4-002b · F-1324 — 조각 dictReadinessGet, BH-import-excel-089). 권한 dict.view(가드 + 서비스 재검사) */
@Controller()
export class DictReadinessController {
  constructor(@InjectDb() private readonly db: Db) {}

  @Can('dict.view')
  @Errors('SERVER_INTERNAL')
  @op(OPS.dictReadinessGet)
  @ok(OPS.dictReadinessGet)
  @Get('dict-readiness')
  get(@CurrentActor() me: Actor) {
    return dictReadiness(this.db, me);
  }
}

/** 올리기 전 기준본(T-P4-002 · F-1272 — 조각 dictBaselinesGetLatest). 권한 dict.view(가드 + 서비스 재검사) */
@Controller()
export class DictBaselinesController {
  constructor(private readonly files: DictBatchFilesService) {}

  // 올리기 전 기준본(T-P4-002 · F-1272) — 내가 내려받은 이 종류의 가장 최근 기록, 없으면 204
  @Can('dict.view')
  @Errors('VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @op(OPS.dictBaselinesGetLatest)
  @ApiQuery(OPS.dictBaselinesGetLatest.params.kind)
  @ok(OPS.dictBaselinesGetLatest)
  @ApiResponse({ status: OPS.dictBaselinesGetLatest.noContent.status, description: OPS.dictBaselinesGetLatest.noContent.description })
  @Get('dict-baselines/latest')
  async getLatest(@CurrentActor() me: Actor, @Query('kind') kind: unknown, @Res({ passthrough: true }) reply: FastifyReply) {
    const bl = await this.files.latestBaseline(me, kind);
    if (!bl) { void reply.status(204); return undefined; }
    return bl;
  }
}
