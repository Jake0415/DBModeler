import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBody, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { canUser } from '@neodb/rules';
import { Can, CurrentActor, baseCtx } from '../auth/guards.js';
import { DenyBy } from '../auth/perm-meta.js';
import { Errors } from '../common/error-meta.js';
import { completeIdempotencyInTx } from '../common/idempotency.interceptor.js';
import { ref } from '../openapi/schemas.js';
import type { WriteOrigin } from '../catalog/catalog.service.js';
import { AREA_DOC_ERRORS, AREA_LIFE_OPS as OPS, AREA_LIFE_PARAMS as P } from './area-life-contract.js';
import { requestRoleDeny } from './area-life-plan.js';
import { AreaLifeService } from './area-life.service.js';

const origin = (req: FastifyRequest): WriteOrigin & { requestId: string | null } => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null, requestId: typeof req.id === 'string' ? req.id : null });
const WRITE = ['SESSION_ORIGIN_MISMATCH', 'FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED'] as const;

/**
 * 업무 영역 정리(T-P6-202) — 계약 조각 packages/api-client/contract/fragments/area-life.openapi.json 그대로(operationId = areas{핸들러}).
 * 권한: area.manage(Admin) — 가드 + 서비스 실행 직전 재검사. 보관함 · 자동 영구 삭제는 model.view(누가 열든), 정리 요청은 model.edit + rules areaRequestGate.
 */
@Controller()
// operationId = areas{핸들러}(operation-id.ts — 컨트롤러 이름이 모듈 접두사). catalog의 AreasController와 핸들러 이름이 겹치지 않는다
export class AreasController {
  constructor(private readonly svc: AreaLifeService) {}

  @Can('model.view')
  @Errors('FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasArchive.summary, description: OPS.areasArchive.description })
  @ApiParam(P.CODE)
  @ApiOkResponse({ description: '보관함', schema: ref('AreaArchive') })
  @Get('systems/:code/areas/archive')
  archive(@CurrentActor() me: Actor, @Param('code') code: string) {
    return this.svc.archive(me, code);
  }

  @Can('model.view')
  @Errors('SESSION_ORIGIN_MISMATCH', 'FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasPurgeExpired.summary, description: OPS.areasPurgeExpired.description })
  @ApiParam(P.CODE)
  @ApiOkResponse({ description: '정리함(할 것이 없어도 200)', schema: ref('AreaPurgeExpiredResult') })
  @HttpCode(200)
  @Post('systems/:code/areas/purge-expired')
  purgeExpired(@CurrentActor() me: Actor, @Param('code') code: string) {
    return this.svc.purgeExpired(me, code);
  }

  @Can('area.manage')
  @Errors('NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasCleanupPreview.summary, description: OPS.areasCleanupPreview.description })
  @ApiParam(P.AREA_ID)
  @ApiOkResponse({ description: '미리보기', schema: ref('AreaCleanupPreview') })
  @Get('areas/:areaId/cleanup')
  cleanupPreview(@CurrentActor() me: Actor, @Param('areaId') id: string) {
    return this.svc.cleanupPreview(me, id);
  }

  @Can('area.manage')
  @Errors(...WRITE, 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'LOCK_HELD')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasCleanup.summary, description: OPS.areasCleanup.description })
  @ApiParam(P.AREA_ID)
  @ApiHeader(P.IF_MATCH)
  @ApiBody({ schema: ref('AreaCleanupBody') })
  @ApiOkResponse({ description: '사용 중지 · 삭제함', schema: ref('AreaLifeResult') })
  @HttpCode(200)
  @Post('areas/:areaId/cleanup')
  cleanup(@CurrentActor() me: Actor, @Param('areaId') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.cleanup(me, id, ifMatch, body, origin(req));
  }

  @Can('area.manage')
  @Errors(...WRITE, 'CONFLICT_DUPLICATE')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasRestore.summary, description: OPS.areasRestore.description })
  @ApiParam(P.AREA_ID)
  @ApiHeader(P.IF_MATCH)
  @ApiOkResponse({ description: '다시 씀', schema: ref('AreaLifeResult') })
  @HttpCode(200)
  @Post('areas/:areaId/restore')
  restore(@CurrentActor() me: Actor, @Param('areaId') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.restore(me, id, ifMatch, body, origin(req));
  }

  @Can('area.manage')
  @Errors(...WRITE, 'CONFLICT_DUPLICATE')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasRevive.summary, description: OPS.areasRevive.description })
  @ApiParam(P.AREA_ID)
  @ApiHeader(P.IF_MATCH)
  @ApiOkResponse({ description: '되살림', schema: ref('AreaLifeResult') })
  @HttpCode(200)
  @Post('areas/:areaId/revive')
  revive(@CurrentActor() me: Actor, @Param('areaId') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.revive(me, id, ifMatch, body, origin(req));
  }

  @Can('area.manage')
  @Errors(...WRITE, 'VALIDATION_REQUIRED_SELECT', 'LOCK_HELD')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasPurge.summary, description: OPS.areasPurge.description })
  @ApiParam(P.AREA_ID)
  @ApiHeader(P.IF_MATCH)
  @ApiBody({ schema: ref('AreaPurgeBody') })
  @ApiOkResponse({ description: '영구 삭제함', schema: ref('AreaLifeResult') })
  @HttpCode(200)
  @Post('areas/:areaId/purge')
  purge(@CurrentActor() me: Actor, @Param('areaId') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.purge(me, id, ifMatch, body, origin(req));
  }

  @Can('area.manage')
  @Errors('NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasMovePreview.summary, description: OPS.areasMovePreview.description })
  @ApiParam(P.AREA_ID)
  @ApiQuery(P.TARGET_OPT)
  @ApiOkResponse({ description: '미리보기', schema: ref('AreaMovePreview') })
  @Get('areas/:areaId/move-preview')
  movePreview(@CurrentActor() me: Actor, @Param('areaId') id: string, @Query('target') target: unknown) {
    return this.svc.movePreview(me, id, target);
  }

  @Can('area.manage')
  @Errors(...WRITE, 'VALIDATION_FORMAT', 'CONFLICT_DUPLICATE', 'LOCK_HELD', ...AREA_DOC_ERRORS)
  @ApiOperation({ tags: ['areas'], summary: OPS.areasMove.summary, description: OPS.areasMove.description })
  @ApiParam(P.AREA_ID)
  @ApiHeader(P.IF_MATCH)
  @ApiBody({ schema: ref('AreaMoveBody') })
  @ApiOkResponse({ description: '옮김', schema: ref('AreaMoveResult') })
  @HttpCode(200)
  @Post('areas/:areaId/move')
  move(@CurrentActor() me: Actor, @Param('areaId') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.move(me, id, ifMatch, body, origin(req));
  }

  @Can('area.manage')
  @Errors(...WRITE, 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'CONFLICT_DUPLICATE', 'LOCK_HELD', ...AREA_DOC_ERRORS)
  @ApiOperation({ tags: ['areas'], summary: OPS.areasClone.summary, description: OPS.areasClone.description })
  @ApiParam(P.AREA_ID)
  @ApiHeader(P.IF_MATCH)
  @ApiHeader(P.IDEM)
  @ApiBody({ schema: ref('AreaCloneBody') })
  @ApiCreatedResponse({ description: '복제함', schema: ref('AreaCloneResult') })
  @Post('areas/:areaId/clone')
  clone(
    @CurrentActor() me: Actor, @Param('areaId') id: string, @Headers('if-match') ifMatch: string | undefined, @Headers('idempotency-key') key: string | undefined,
    @Body() body: unknown, @Req() req: FastifyRequest,
  ) {
    // 멱등 키 끝남 기록을 복제 행 · 감사와 같은 커밋에(TP6202-06 · F-1545) — 저장 응답 = 201 · 본문(머리 없음 — 인터셉터가 저장할 것과 같음)
    return this.svc.clone(me, id, ifMatch, key, body, origin(req), (tx, d) => completeIdempotencyInTx(tx, req, { status: 201, body: d, headers: {} }));
  }

  @Can('area.manage')
  @Errors('VALIDATION_FORMAT', 'NOT_FOUND', 'CONFLICT_STATE', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasBulkPlan.summary, description: OPS.areasBulkPlan.description })
  @ApiParam(P.CODE)
  @ApiQuery(P.TARGET_REQ)
  @ApiOkResponse({ description: '계획', schema: ref('AreaBulkPlan') })
  @Get('systems/:code/areas/bulk-plan')
  bulkPlan(@CurrentActor() me: Actor, @Param('code') code: string, @Query('target') target: unknown) {
    return this.svc.bulkPlan(me, code, target);
  }

  @Can('area.manage')
  @Errors('SESSION_ORIGIN_MISMATCH', 'FORBIDDEN_STALE_PERMISSION', 'VALIDATION_FORMAT', 'NOT_FOUND', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED', ...AREA_DOC_ERRORS)
  @ApiOperation({ tags: ['areas'], summary: OPS.areasBulkRun.summary, description: OPS.areasBulkRun.description })
  @ApiParam(P.CODE)
  @ApiHeader(P.IDEM)
  @ApiBody({ schema: ref('AreaBulkBody') })
  @ApiOkResponse({ description: '결과', schema: ref('AreaBulkResult') })
  @HttpCode(200)
  @Post('systems/:code/areas/bulk')
  bulkRun(@CurrentActor() me: Actor, @Param('code') code: string, @Headers('idempotency-key') key: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.bulkRun(me, code, key, body, origin(req));
  }

  @Can('model.edit')
  // model.edit 없는 계정(Admin 단독 · DA 등)도 계약의 역할별 사유로(F-1806) — 허용 판정 · x-perm은 model.edit 그대로
  @DenyBy((a) => requestRoleDeny(canUser(baseCtx(), a, 'area.manage'), a.roles.includes('modeler'), false))
  @Errors('SESSION_ORIGIN_MISMATCH', 'FORBIDDEN_STALE_PERMISSION', 'FORBIDDEN_SCOPE', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'NOT_FOUND', 'CONFLICT_STATE', 'LOCK_HELD', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasCleanupRequest.summary, description: OPS.areasCleanupRequest.description })
  @ApiParam(P.AREA_ID)
  @ApiBody({ schema: ref('AreaRequestBody') })
  @ApiOkResponse({ description: '요청함', schema: ref('AreaRequestResult') })
  @HttpCode(200)
  @Post('areas/:areaId/cleanup-requests')
  cleanupRequest(@CurrentActor() me: Actor, @Param('areaId') id: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.cleanupRequest(me, id, body, origin(req));
  }
}
