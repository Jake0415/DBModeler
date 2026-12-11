import { Body, Controller, Get, Headers, HttpCode, Param, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiHeader, ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyReplay, IdempotencyScope } from '../common/idempotency.interceptor.js';
import type { WriteOrigin } from '../dict-batch/dict-batch.sql.js';
import { COMMON_EDITIONS_OPS as OPS, P } from './common-editions-contract.js';
import { EditionUploadReceiver, editionOf } from './common-editions-files.js';
import { ifMatchRev } from './common-editions-input.js';
import { CommonEditionsService } from './common-editions.service.js';
import { CommonEditionItemsService } from './editions.service.js';
import type { CommonBatchDto } from './common-editions.sql.js';

const origin = (req: FastifyRequest): WriteOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
const withEtag = async (reply: FastifyReply, p: Promise<CommonBatchDto>): Promise<CommonBatchDto> => {
  const r = await p;
  void reply.header('ETag', String(r.rev));
  return r;
};
type Op = { summary: string; description: string; ok: { status: number; description: string; content: unknown } };
const ok = (o: Op) => ApiResponse({ status: o.ok.status, description: o.ok.description, content: o.ok.content as never });
const op = (tag: string) => (o: Op) => ApiOperation({ tags: [tag], summary: o.summary, description: o.description });
const batchOp = op('common-batches'), editionOp = op('common-editions');
const body = (name: string) => ApiBody({ schema: { $ref: `#/components/schemas/${name}` } });
const param = (p: object) => ApiParam(p as never);
const query = (p: object) => ApiQuery(p as never);
const header = (p: object) => ApiHeader(p as never);
const WRITE = ['NOT_FOUND', 'FORBIDDEN_STALE_PERMISSION', 'CONFLICT_STATE', 'CONFLICT_STALE_REVISION'] as const;

/** 공통표준 새 판(T-P3-602a) — 계약 조각 common-editions.openapi.json. 올리기 · 조회 · 취소 = dict.view, 고르기 · 보완 · 신청 = dict.common(자기 묶음) */
@Controller()
export class CommonBatchesController {
  constructor(private readonly svc: CommonEditionsService) {}

  @Can('dict.view')
  @UseGuards(EditionUploadReceiver)
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_FILE_TYPE', 'VALIDATION_FILE_TOO_LARGE', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'CONFLICT_STATE', 'CONFLICT_DUPLICATE')
  @IdempotencyScope(({ actor, moduleRef }) => moduleRef.get(CommonEditionsService, { strict: false }).assertScope(actor, 'dict.view'))
  @batchOp(OPS.commonBatchesUpload)
  @header(P.idempotencyKey)
  @ApiConsumes('multipart/form-data')
  @body('CommonBatchUpload')
  @ok(OPS.commonBatchesUpload)
  @HttpCode(202)
  @Post('common-batches')
  upload(@CurrentActor() me: Actor, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.upload(me, editionOf(req), origin(req)));
  }

  @Can('dict.view')
  @Errors('VALIDATION_FORMAT')
  @batchOp(OPS.commonBatchesList)
  @query(P.cursor)
  @query(P.limit)
  @ok(OPS.commonBatchesList)
  @Get('common-batches')
  list(@CurrentActor() me: Actor, @Query() q: Record<string, unknown>) {
    return this.svc.list(me, q ?? {});
  }

  @Can('dict.view')
  @Errors('NOT_FOUND', 'VALIDATION_FORMAT')
  @batchOp(OPS.commonBatchesGet)
  @param(P.id)
  @ok(OPS.commonBatchesGet)
  @Get('common-batches/:id')
  get(@CurrentActor() me: Actor, @Param('id') id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.get(me, id));
  }

  @Can('dict.view')
  @Errors('NOT_FOUND', 'VALIDATION_FORMAT')
  @batchOp(OPS.commonBatchesListRows)
  @param(P.id)
  @query(P.change)
  @query(P.kind)
  @query(P.level)
  @query(P.picked)
  @query(P.q)
  @query(P.cursor)
  @query(P.rowsLimit)
  @ok(OPS.commonBatchesListRows)
  @Get('common-batches/:id/rows')
  listRows(@CurrentActor() me: Actor, @Param('id') id: string, @Query() q: Record<string, unknown>) {
    return this.svc.listRows(me, id, q ?? {});
  }

  @Can('dict.common')
  @Errors(...WRITE, 'VALIDATION_FORMAT')
  @batchOp(OPS.commonBatchesPick)
  @param(P.id)
  @header(P.ifMatch)
  @body('CommonPickRequest')
  @ok(OPS.commonBatchesPick)
  @Put('common-batches/:id/picks')
  pick(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') rev: string | undefined, @Body() b: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.pick(me, id, ifMatchRev(rev, 'VALIDATION_MALFORMED'), b, origin(req)));
  }

  @Can('dict.common')
  @Errors(...WRITE, 'VALIDATION_FORMAT')
  @batchOp(OPS.commonBatchesSetSupplement)
  @param(P.id)
  @param(P.codeId)
  @header(P.ifMatch)
  @body('CommonSupplementRequest')
  @ok(OPS.commonBatchesSetSupplement)
  @Put('common-batches/:id/supplements/:codeId')
  setSupplement(@CurrentActor() me: Actor, @Param('id') id: string, @Param('codeId') codeId: string, @Headers('if-match') rev: string | undefined, @Body() b: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.setSupplement(me, id, codeId, ifMatchRev(rev, 'VALIDATION_MALFORMED'), b, origin(req)));
  }

  @Can('dict.common')
  @Errors(...WRITE, 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'CONFLICT_DUPLICATE', 'DICT_BATCH_CHANGED', 'SERVER_AUDIT_FAILED')
  @IdempotencyScope(({ req, actor, moduleRef }) => moduleRef.get(CommonEditionsService, { strict: false }).assertScope(actor, 'dict.common', (req.params as { id: string }).id))
  @IdempotencyReplay(({ actor, moduleRef, body: saved }) => moduleRef.get(CommonEditionsService, { strict: false }).replaySubmitted(actor, saved))
  @batchOp(OPS.commonBatchesSubmit)
  @param(P.id)
  @header(P.ifMatch)
  @header(P.idempotencyKey)
  @body('CommonSubmitRequest')
  @ok(OPS.commonBatchesSubmit)
  @HttpCode(201)
  @Post('common-batches/:id/submit')
  submit(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') rev: string | undefined, @Body() b: unknown, @Req() req: FastifyRequest) {
    return this.svc.submit(me, id, ifMatchRev(rev, 'VALIDATION_MALFORMED'), b, origin(req));
  }

  @Can('dict.view')
  @Errors(...WRITE, 'VALIDATION_FORMAT')
  @batchOp(OPS.commonBatchesDiscard)
  @param(P.id)
  @header(P.ifMatch)
  @ok(OPS.commonBatchesDiscard)
  @HttpCode(200)
  @Post('common-batches/:id/discard')
  discard(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') rev: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.discard(me, id, ifMatchRev(rev, 'VALIDATION_FORMAT'), origin(req)));
  }

  @Can('dict.view')
  @Errors('NOT_FOUND', 'VALIDATION_FORMAT', 'SERVER_AUDIT_FAILED')
  @batchOp(OPS.commonBatchesExportConflicts)
  @param(P.id)
  @ok(OPS.commonBatchesExportConflicts)
  @Get('common-batches/:id/conflicts')
  async exportConflicts(@CurrentActor() me: Actor, @Param('id') id: string, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const f = await this.svc.exportConflicts(me, id, origin(req));
    void reply.header('Content-Type', 'text/csv; charset=utf-8').header('Content-Disposition', f.disposition);
    return f.body;
  }
}

@Controller()
export class CommonEditionsController {
  constructor(private readonly svc: CommonEditionItemsService) {}

  @Can('dict.view')
  @Errors('NOT_FOUND', 'VALIDATION_FORMAT')
  @editionOp(OPS.commonEditionsListItems)
  @param(P.ver)
  @query(P.kindRequired)
  @query(P.q)
  @query(P.enacted)
  @query(P.retired)
  @query(P.cursor)
  @query(P.limit)
  @ok(OPS.commonEditionsListItems)
  @Get('common-editions/:ver/items')
  listItems(@CurrentActor() me: Actor, @Param('ver') ver: string, @Query() q: Record<string, unknown>) {
    return this.svc.listItems(me, ver, q ?? {});
  }

  @Can('dict.view')
  @Errors('NOT_FOUND', 'VALIDATION_FORMAT')
  @editionOp(OPS.commonEditionsCompare)
  @query(P.from)
  @query(P.to)
  @query(P.kind)
  @query(P.change)
  @query(P.cursor)
  @query(P.limit)
  @ok(OPS.commonEditionsCompare)
  @Get('common-editions/compare')
  compare(@CurrentActor() me: Actor, @Query() q: Record<string, unknown>) {
    return this.svc.compare(me, q ?? {});
  }
}
