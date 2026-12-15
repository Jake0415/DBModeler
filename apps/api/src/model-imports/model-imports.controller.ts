import { Body, Controller, Get, Headers, HttpCode, Param, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBody, ApiConsumes, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyBody, IdempotencyScope } from '../common/idempotency.interceptor.js';
import { DdlUploadService, ddlFingerprintBody } from './ddl-upload.service.js';
import { ref } from '../openapi/schemas.js';
import type { WriteOrigin } from './access.js';
import { MODEL_IMPORTS_OPS as OPS } from './model-imports-contract.js';
import { ModelImportsService } from './model-imports.service.js';
import { UploadReceiver, UploadService, uploadOf, type ReceivedUpload } from './upload.service.js';

const origin = (req: FastifyRequest): WriteOrigin => ({
  ip: req.ip ?? null, rev: req.session?.rev ?? null,
  ua: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 500) : null, requestId: typeof req.id === 'string' ? req.id : null,
});
const withEtag = async <T,>(reply: FastifyReply, p: Promise<T>, rev: (x: T) => number): Promise<T> => {
  const r = await p;
  void reply.header('ETag', String(rev(r)));
  return r;
};
const WRITE = ['SESSION_ORIGIN_MISMATCH', 'FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT'] as const;
const VIEW = ['FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL'] as const;

/**
 * 엑셀 정의서 가져오기(T-P2-302) — 계약 조각 packages/api-client/contract/fragments/model-imports.openapi.json 그대로(operationId = modelImports{핸들러}).
 * 권한: 올리기 · 선택 · 적용 · 버리기 · 취소 = model.edit(담당 시스템, 새 영역이면 추가로 area.create — 서비스가 대상까지 다시 본다),
 * 조회 = 올린 사람 또는 model.view + 열람 범위. 가드(@Can) + 서비스 트랜잭션 안 재검사.
 */
@Controller()
export class ModelImportsController {
  constructor(private readonly svc: ModelImportsService, private readonly uploads: UploadService, private readonly ddl: DdlUploadService) {}

  @Can('model.edit')
  @UseGuards(UploadReceiver)
  @Errors(...VIEW, ...WRITE, 'VALIDATION_FILE_TYPE', 'VALIDATION_FILE_TOO_LARGE', 'VALIDATION_FORMAT', 'CONFLICT_DUPLICATE', 'CONFLICT_STATE', 'LOCK_HELD')
  @IdempotencyScope(async ({ req, actor, moduleRef }) => {
    const u = (req as FastifyRequest & { neodbUpload?: ReceivedUpload }).neodbUpload;
    await moduleRef.get(UploadService, { strict: false }).assertScope(actor, String((req.params as { code?: string }).code ?? ''), u?.fields ?? {});
  })
  @ApiOperation({ tags: ['model-imports'], summary: OPS.modelImportsUpload.summary, description: OPS.modelImportsUpload.description })
  @ApiParam(OPS.modelImportsUpload.params.code)
  @ApiHeader(OPS.modelImportsUpload.params['Idempotency-Key'])
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: ref('ModelImportUpload') })
  @ApiAcceptedResponse({ description: '묶음을 만들었고 읽는 중', schema: ref('ModelImport') })
  @HttpCode(202)
  @Post('systems/:code/model-imports')
  upload(@CurrentActor() me: Actor, @Param('code') code: string, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.uploads.upload(me, code, uploadOf(req), origin(req)), (r) => r.rev);
  }

  @Can('model.edit')
  @Errors(...VIEW, ...WRITE, 'VALIDATION_FILE_TOO_LARGE', 'VALIDATION_FORMAT', 'CONFLICT_DUPLICATE', 'CONFLICT_STATE', 'LOCK_HELD')
  @IdempotencyScope(({ req, actor, moduleRef }) => moduleRef.get(DdlUploadService, { strict: false }).assertScope(actor, String((req.params as { code?: string }).code ?? ''), req.body))
  @IdempotencyBody(ddlFingerprintBody)
  @ApiOperation({ tags: ['model-imports'], summary: OPS.modelImportsUploadDdl.summary, description: OPS.modelImportsUploadDdl.description })
  @ApiParam(OPS.modelImportsUploadDdl.params.code)
  @ApiHeader(OPS.modelImportsUploadDdl.params['Idempotency-Key'])
  @ApiBody({ schema: ref('ModelImportDdlUpload') })
  @ApiCreatedResponse({ description: '묶음을 만들고 읽었다(ready — 미리보기 가능, failed — 테이블 없음)', schema: ref('ModelImportDdlCreated') })
  @HttpCode(201)
  @Post('systems/:code/model-imports/ddl')
  uploadDdl(@CurrentActor() me: Actor, @Param('code') code: string, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.ddl.upload(me, code, body, origin(req)), (r) => r.batch.rev);
  }

  @Can('model.view')
  @Errors(...VIEW)
  @ApiOperation({ tags: ['model-imports'], summary: OPS.modelImportsGet.summary, description: OPS.modelImportsGet.description })
  @ApiParam(OPS.modelImportsGet.params.id)
  @ApiOkResponse({ description: '묶음 상세', schema: ref('ModelImportDetail') })
  @Get('model-imports/:id')
  get(@CurrentActor() me: Actor, @Param('id') id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.get(me, id), (r) => r.batch.rev);
  }

  @Can('model.view')
  @Errors(...VIEW)
  @ApiOperation({ tags: ['model-imports'], summary: OPS.modelImportsListIssues.summary, description: OPS.modelImportsListIssues.description })
  @ApiParam(OPS.modelImportsListIssues.params.id)
  @ApiQuery(OPS.modelImportsListIssues.params.lv)
  @ApiQuery(OPS.modelImportsListIssues.params.cursor)
  @ApiQuery(OPS.modelImportsListIssues.params.limit)
  @ApiOkResponse({ description: '문제 한 페이지', schema: ref('ImportIssuePage') })
  @Get('model-imports/:id/issues')
  listIssues(@CurrentActor() me: Actor, @Param('id') id: string, @Query() q: Record<string, unknown>) {
    return this.svc.listIssues(me, id, q ?? {});
  }

  @Can('model.view')
  @Errors(...VIEW, 'CONFLICT_STATE')
  @ApiOperation({ tags: ['model-imports'], summary: OPS.modelImportsGetPlan.summary, description: OPS.modelImportsGetPlan.description })
  @ApiParam(OPS.modelImportsGetPlan.params.id)
  @ApiOkResponse({ description: '초안과 계획(응답 모양 — 열람 범위로 거른 ModelDefPlanView)', schema: ref('ModelImportPlan') })
  @Get('model-imports/:id/plan')
  getPlan(@CurrentActor() me: Actor, @Param('id') id: string) {
    return this.svc.getPlan(me, id);
  }

  @Can('model.edit')
  @Errors(...VIEW, ...WRITE, 'VALIDATION_FORMAT', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'CONFLICT_DUPLICATE', 'LOCK_HELD')
  @ApiOperation({ tags: ['model-imports'], summary: OPS.modelImportsUpdateChoices.summary, description: OPS.modelImportsUpdateChoices.description })
  @ApiParam(OPS.modelImportsUpdateChoices.params.id)
  @ApiHeader(OPS.modelImportsUpdateChoices.params['If-Match'])
  @ApiBody({ schema: ref('ModelImportChoicesUpdate') })
  @ApiOkResponse({ description: '다시 계획한 묶음', schema: ref('ModelImportDetail') })
  @Put('model-imports/:id/choices')
  updateChoices(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.updateChoices(me, id, ifMatch, body, origin(req)), (r) => r.batch.rev);
  }

  @Can('model.edit')
  @Errors(...VIEW, ...WRITE, 'VALIDATION_FORMAT', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'CONFLICT_DUPLICATE', 'LOCK_HELD', 'IMPORT_PLAN_CHANGED', 'IMPORT_BLOCKED', 'SERVER_AUDIT_FAILED')
  @IdempotencyScope(({ req, actor, moduleRef }) => moduleRef.get(ModelImportsService, { strict: false }).assertWriteScope(actor, String((req.params as { id?: string }).id ?? ''), 'commit'))
  @ApiOperation({ tags: ['model-imports'], summary: OPS.modelImportsCommit.summary, description: OPS.modelImportsCommit.description })
  @ApiParam(OPS.modelImportsCommit.params.id)
  @ApiHeader(OPS.modelImportsCommit.params['If-Match'])
  @ApiHeader(OPS.modelImportsCommit.params['Idempotency-Key'])
  @ApiBody({ schema: ref('ModelImportCommit') })
  @ApiOkResponse({ description: '적용함', schema: ref('ModelImportCommitResult') })
  @HttpCode(200)
  @Post('model-imports/:id/commit')
  commit(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.commit(me, id, ifMatch, body, origin(req));
  }

  @Can('model.edit')
  @Errors(...VIEW, ...WRITE, 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE')
  @ApiOperation({ tags: ['model-imports'], summary: OPS.modelImportsDiscard.summary, description: OPS.modelImportsDiscard.description })
  @ApiParam(OPS.modelImportsDiscard.params.id)
  @ApiHeader(OPS.modelImportsDiscard.params['If-Match'])
  @ApiOkResponse({ description: '버린 묶음', schema: ref('ModelImport') })
  @HttpCode(200)
  @Post('model-imports/:id/discard')
  discard(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.discard(me, id, ifMatch, origin(req)), (r) => r.rev);
  }

  @Can('model.edit')
  @Errors(...VIEW, ...WRITE, 'CONFLICT_DUPLICATE', 'VALIDATION_FORMAT', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'LOCK_HELD', 'IMPORT_PLAN_CHANGED', 'SERVER_AUDIT_FAILED')
  @IdempotencyScope(({ req, actor, moduleRef }) => moduleRef.get(ModelImportsService, { strict: false }).assertWriteScope(actor, String((req.params as { id?: string }).id ?? ''), 'undo'))
  @ApiOperation({ tags: ['model-imports'], summary: OPS.modelImportsUndo.summary, description: OPS.modelImportsUndo.description })
  @ApiParam(OPS.modelImportsUndo.params.id)
  @ApiHeader(OPS.modelImportsUndo.params['If-Match'])
  @ApiHeader(OPS.modelImportsUndo.params['Idempotency-Key'])
  @ApiBody({ schema: ref('ModelImportUndo') })
  @ApiOkResponse({ description: '취소 계획(dryRun) 또는 취소 결과', schema: ref('ModelImportUndoResult') })
  @HttpCode(200)
  @Post('model-imports/:id/undo')
  undo(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.undo(me, id, ifMatch, body, origin(req));
  }

  @Can('model.view')
  @Errors(...VIEW)
  @ApiOperation({ tags: ['model-imports'], summary: OPS.modelImportsListByArea.summary, description: OPS.modelImportsListByArea.description })
  @ApiParam(OPS.modelImportsListByArea.params.areaId)
  @ApiQuery(OPS.modelImportsListByArea.params.cursor)
  @ApiQuery(OPS.modelImportsListByArea.params.limit)
  @ApiOkResponse({ description: '이력 한 페이지', schema: ref('ModelImportHistoryPage') })
  @Get('areas/:areaId/model-imports')
  listByArea(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Query() q: Record<string, unknown>) {
    return this.svc.listByArea(me, areaId, q ?? {});
  }
}
