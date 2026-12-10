import { Body, Controller, Get, Headers, HttpCode, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyBody, IdempotencyScope } from '../common/idempotency.interceptor.js';
import { ref } from '../openapi/schemas.js';
import { MODEL_VERSIONS_OPS as OPS } from './model-versions-contract.js';
import { ModelEditService, purgeFingerprintBody } from './model-edit.service.js';
import { MODEL_P3_OPS as P3 } from './model-p3-contract.js';
import { ModelReadService } from './model-read.service.js';
import { MODEL_WORK_OPS as WORK } from './model-work-contract.js';
import { ModelVersionsService, type WriteOrigin } from './model-versions.service.js';

const origin = (req: FastifyRequest): WriteOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null, requestId: String(req.id) });
const VIEW = ['FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL'] as const;
const ua = (req: FastifyRequest) => req.headers['user-agent'] ?? null;
const p3 = <K extends keyof typeof P3>(op: K) => P3[op].params as unknown as Record<string, never>;
/** 작업본을 고치는 두 명령의 공통 오류 */
const EDIT = ['FORBIDDEN_SCOPE', 'FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'CONFLICT_FROZEN',
  'LOCK_HELD', 'SERVER_UNAVAILABLE', 'SERVER_INTERNAL'] as const;
const READ = ['FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_FORMAT', 'SERVER_INTERNAL'] as const;
const p = <K extends keyof typeof OPS>(op: K) => OPS[op].params as unknown as Record<string, never>;

/**
 * 모델 버전(T-P2-602) — 계약 조각 packages/api-client/contract/fragments/model-versions.openapi.json 그대로(operationId = modelVersions{핸들러} · approvalsListSnapshotItems).
 * 권한: 가드(@Can) + 서비스 재검사(지금 DB의 사용자 · 영역 범위). 결재 중 · 반려 · 회수 사본의 열람 거절은 404(존재를 숨김).
 * 확정 신청 · 다음 작업 버전은 Idempotency-Key(공용 인터셉터 — 같은 키 재시도 = 같은 응답, 다른 본문 · 처리 중 409). 차지 · 재생 전에 영역 범위를 지금 DB로 본다.
 */
@Controller()
export class ModelVersionsController {
  constructor(private readonly svc: ModelVersionsService, private readonly edits: ModelEditService, private readonly reads: ModelReadService) {}

  @Can('model.view')
  @Errors(...VIEW)
  @ApiOperation({ tags: ['model-versions'], summary: OPS.modelVersionsList.summary, description: OPS.modelVersionsList.description })
  @ApiParam(p('modelVersionsList').areaId)
  @ApiOkResponse({ description: OPS.modelVersionsList.ok.description, schema: ref('ModelVersionList') })
  @Get('areas/:areaId/versions')
  list(@CurrentActor() me: Actor, @Param('areaId') areaId: string) {
    return this.svc.list(me, areaId);
  }

  @Can('model.submit')
  @Errors('FORBIDDEN_SCOPE', 'FORBIDDEN_STALE_PERMISSION', 'SESSION_ORIGIN_MISMATCH', 'NOT_FOUND', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED',
    'VALIDATION_MODEL_CHECK', 'CONFLICT_FROZEN', 'CONFLICT_STATE', 'CONFLICT_STALE_REVISION', 'CONFLICT_DUPLICATE', 'SERVER_INTERNAL', 'SERVER_UNAVAILABLE', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['model-versions'], summary: OPS.modelVersionsSubmit.summary, description: OPS.modelVersionsSubmit.description })
  @ApiParam(p('modelVersionsSubmit').areaId)
  @ApiParam(p('modelVersionsSubmit').ver)
  @ApiHeader(p('modelVersionsSubmit')['Idempotency-Key'])
  @IdempotencyScope(({ moduleRef, req, actor }) => moduleRef.get(ModelVersionsService, { strict: false }).assertScope(actor, (req.params as { areaId: string }).areaId, 'model.submit'))
  @ApiBody({ required: true, schema: ref('ModelSubmitRequest') })
  @ApiResponse({ status: 422, description: '모델 검증 막음', schema: ref('ModelCheckBlockedError') })
  @ApiCreatedResponse({ description: OPS.modelVersionsSubmit.ok.description, schema: ref('ModelSubmitResult'), headers: { Location: { description: '/api/v1/approvals/{docId}', schema: { type: 'string' } } } })
  @Post('areas/:areaId/versions/:ver/submit')
  async submit(
    @CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Headers('idempotency-key') key: string,
    @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const r = await this.svc.submit(me, areaId, ver, key, body, origin(req));
    void reply.header('Location', `/api/v1/approvals/${encodeURIComponent(r.docId)}`);
    return r;
  }

  @Can('model.view')
  @Errors(...VIEW, 'VALIDATION_FORMAT')
  @ApiOperation({ tags: ['model-versions'], summary: OPS.modelVersionsGetSnapshot.summary, description: OPS.modelVersionsGetSnapshot.description })
  @ApiParam(p('modelVersionsGetSnapshot').areaId)
  @ApiParam(p('modelVersionsGetSnapshot').ver)
  @ApiQuery(p('modelVersionsGetSnapshot').snapshotId)
  @ApiQuery(p('modelVersionsGetSnapshot').hash)
  @ApiOkResponse({ description: OPS.modelVersionsGetSnapshot.ok.description, schema: ref('ModelSnapshot') })
  @Get('areas/:areaId/versions/:ver/snapshot')
  getSnapshot(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Query() q: Record<string, unknown>) {
    return this.svc.getSnapshot(me, areaId, ver, q ?? {});
  }

  @Can('model.edit')
  @Errors('FORBIDDEN_SCOPE', 'FORBIDDEN_STALE_PERMISSION', 'SESSION_ORIGIN_MISMATCH', 'NOT_FOUND', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_STATE', 'CONFLICT_DUPLICATE', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['model-versions'], summary: OPS.modelVersionsStartNext.summary, description: OPS.modelVersionsStartNext.description })
  @ApiParam(p('modelVersionsStartNext').areaId)
  @ApiParam(p('modelVersionsStartNext').ver)
  @ApiHeader(p('modelVersionsStartNext')['Idempotency-Key'])
  @IdempotencyScope(({ moduleRef, req, actor }) => moduleRef.get(ModelVersionsService, { strict: false }).assertScope(actor, (req.params as { areaId: string }).areaId, 'model.edit'))
  @ApiResponse({ status: 409, description: '충돌', schema: ref('ModelNextVersionConflict') })
  @ApiOkResponse({ description: OPS.modelVersionsStartNext.ok.description, schema: ref('ModelNextVersionResult') })
  @ApiCreatedResponse({ description: '새 작업 버전을 만듦', schema: ref('ModelNextVersionResult') })
  @HttpCode(200)
  @Post('areas/:areaId/versions/:ver/next')
  async startNext(
    @CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const r = await this.svc.startNext(me, areaId, ver, origin(req));
    void reply.status(r.created ? 201 : 200);
    return r;
  }

  /** 작성 상태 바꾸기(FB-3 · T-P2-G6F12b) — 계약 조각 model-work.openapi.json 그대로. 가드 model.edit + 서비스에서 영역 범위 · 실행 직전 재검사 */
  @Can('model.edit')
  @Errors('FORBIDDEN_SCOPE', 'FORBIDDEN_STALE_PERMISSION', 'SESSION_ORIGIN_MISMATCH', 'NOT_FOUND', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED',
    'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'LOCK_HELD', 'SERVER_AUDIT_FAILED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['model-versions'], summary: WORK.modelVersionsSetWork.summary, description: WORK.modelVersionsSetWork.description })
  @ApiParam(WORK.modelVersionsSetWork.params.areaId as never)
  @ApiParam(WORK.modelVersionsSetWork.params.ver as never)
  @ApiBody({ required: true, schema: ref('WorkSetRequest') })
  @ApiResponse({ status: 409, description: '충돌 — 다른 곳에서 바뀜 · 결재 중 · 확정본 · 보관된 영역', schema: ref('WorkSetConflict') })
  @ApiOkResponse({ description: WORK.modelVersionsSetWork.ok.description, schema: ref('WorkState') })
  @Put('areas/:areaId/versions/:ver/work')
  setWork(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.setWork(me, areaId, ver, body, origin(req));
  }

  /** 지운 항목 묶음 완전히 지우기(T-P3-014a · F-529) — 실행은 collab. 요청 본문 상한 2MiB는 앱 전체 상한(trust-proxy.ts adapterOptions)과 같다 */
  @Can('model.edit')
  @Errors(...EDIT, 'VALIDATION_REQUIRED_INPUT', 'CONFLICT_DUPLICATE', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['model-versions'], summary: P3.modelVersionsPurgeTrash.summary, description: P3.modelVersionsPurgeTrash.description })
  @ApiParam(p3('modelVersionsPurgeTrash').areaId)
  @ApiParam(p3('modelVersionsPurgeTrash').ver)
  @ApiHeader(p3('modelVersionsPurgeTrash')['Idempotency-Key'])
  @IdempotencyScope(({ moduleRef, req, actor }) => moduleRef.get(ModelEditService, { strict: false }).assertPurgeScope(actor, (req.params as { areaId: string }).areaId))
  @IdempotencyBody(purgeFingerprintBody)
  @ApiBody({ required: true, schema: ref('TrashPurgeRequest') })
  @ApiResponse({ status: 409, description: '충돌', schema: ref('TrashPurgeConflict') })
  @ApiOkResponse({ description: P3.modelVersionsPurgeTrash.ok.description, schema: ref('TrashPurgeResult') })
  @HttpCode(200)
  @Post('areas/:areaId/versions/:ver/trash/purge')
  purgeTrash(
    @CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Headers('idempotency-key') key: string, @Body() body: unknown, @Req() req: FastifyRequest,
  ) {
    return this.edits.purgeTrash(me, areaId, ver, key, body, { ...origin(req), ua: ua(req) });
  }

  @Can('model.view')
  @Errors(...READ)
  @ApiOperation({ tags: ['model-versions'], summary: P3.modelVersionsGetPhysBasis.summary, description: P3.modelVersionsGetPhysBasis.description })
  @ApiParam(p3('modelVersionsGetPhysBasis').areaId)
  @ApiParam(p3('modelVersionsGetPhysBasis').ver)
  @ApiOkResponse({ description: P3.modelVersionsGetPhysBasis.ok.description, schema: ref('PhysBasisResult') })
  @Get('areas/:areaId/versions/:ver/phys-basis')
  getPhysBasis(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string) {
    return this.reads.physBasis(me, areaId, ver);
  }

  @Can('model.edit')
  @Errors(...EDIT)
  @ApiOperation({ tags: ['model-versions'], summary: P3.modelVersionsReflectPhys.summary, description: P3.modelVersionsReflectPhys.description })
  @ApiParam(p3('modelVersionsReflectPhys').areaId)
  @ApiParam(p3('modelVersionsReflectPhys').ver)
  @ApiBody({ required: true, schema: ref('PhysReflectRequest') })
  @ApiResponse({ status: 409, description: '충돌', schema: ref('PhysReflectConflict') })
  @ApiOkResponse({ description: P3.modelVersionsReflectPhys.ok.description, schema: ref('PhysReflectResult') })
  @HttpCode(200)
  @Post('areas/:areaId/versions/:ver/phys-basis')
  reflectPhys(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.edits.reflectPhys(me, areaId, ver, body, { ...origin(req), ua: ua(req) });
  }

  @Can('model.view')
  @Errors(...READ)
  @ApiOperation({ tags: ['model-versions'], summary: P3.modelVersionsGetDictLinks.summary, description: P3.modelVersionsGetDictLinks.description })
  @ApiParam(p3('modelVersionsGetDictLinks').areaId)
  @ApiParam(p3('modelVersionsGetDictLinks').ver)
  @ApiOkResponse({ description: P3.modelVersionsGetDictLinks.ok.description, schema: ref('ModelDictLinks') })
  @Get('areas/:areaId/versions/:ver/dict-links')
  getDictLinks(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string) {
    return this.reads.dictLinks(me, areaId, ver);
  }

  @Can('model.view')
  @Errors(...READ)
  @ApiOperation({ tags: ['model-versions'], summary: P3.modelVersionsListPeople.summary, description: P3.modelVersionsListPeople.description })
  @ApiParam(p3('modelVersionsListPeople').areaId)
  @ApiParam(p3('modelVersionsListPeople').ver)
  @ApiOkResponse({ description: P3.modelVersionsListPeople.ok.description, schema: ref('ModelPeople') })
  @Get('areas/:areaId/versions/:ver/people')
  listPeople(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string) {
    return this.reads.people(me, areaId, ver);
  }

  @Can('model.submit')
  @Errors(...VIEW)
  @ApiOperation({ tags: ['model-versions'], summary: OPS.modelVersionsListCcCandidates.summary, description: OPS.modelVersionsListCcCandidates.description })
  @ApiParam(p('modelVersionsListCcCandidates').areaId)
  @ApiOkResponse({ description: OPS.modelVersionsListCcCandidates.ok.description, schema: ref('CcCandidateList') })
  @Get('areas/:areaId/cc-candidates')
  listCcCandidates(@CurrentActor() me: Actor, @Param('areaId') areaId: string) {
    return this.svc.ccCandidates(me, areaId);
  }
}
