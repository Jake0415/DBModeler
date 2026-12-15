import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyScope } from '../common/idempotency.interceptor.js';
import { ref } from '../openapi/schemas.js';
import type { WriteOrigin } from '../model-imports/access.js';
import { MODEL_CROSS_AREA_OPS as OPS } from './cross-area-contract.js';
import { CrossAreaService } from './cross-area.service.js';

const origin = (req: FastifyRequest): WriteOrigin => ({
  ip: req.ip ?? null, rev: req.session?.rev ?? null,
  ua: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 500) : null, requestId: typeof req.id === 'string' ? req.id : null,
});
const VIEW = ['FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL'] as const;

/**
 * 영역 넘나들기(T-P5-102) — 계약 조각 packages/api-client/contract/fragments/model-work-cross-area.openapi.json 그대로(T-P5-101).
 * 옮기기 계획 · 옮기기 = model.edit(가드는 원본, 서비스가 원본 · 대상을 다시 본다), 참조 후보 = model.view + 그 영역 열람 범위.
 */
@Controller()
export class ModelEntitiesController {
  constructor(private readonly svc: CrossAreaService) {}

  @Can('model.edit')
  @Errors(...VIEW, 'VALIDATION_FORMAT')
  @ApiOperation({ tags: ['model-work'], summary: OPS.modelEntitiesGetMovePlan.summary, description: OPS.modelEntitiesGetMovePlan.description })
  @ApiParam(OPS.modelEntitiesGetMovePlan.params.areaId)
  @ApiParam(OPS.modelEntitiesGetMovePlan.params.entityId)
  @ApiQuery(OPS.modelEntitiesGetMovePlan.params.to)
  @ApiOkResponse({ description: '대상 목록 · 영향', schema: ref('EntityMovePlan') })
  @Get('areas/:areaId/entities/:entityId/move-plan')
  getMovePlan(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('entityId') entityId: string, @Query('to') to: unknown) {
    return this.svc.movePlan(me, areaId, entityId, to);
  }

  @Can('model.edit')
  @Errors(...VIEW, 'SESSION_ORIGIN_MISMATCH', 'FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'CONFLICT_DUPLICATE', 'LOCK_HELD', 'SERVER_AUDIT_FAILED')
  @IdempotencyScope(({ req, actor, moduleRef }) => moduleRef.get(CrossAreaService, { strict: false }).assertMoveScope(actor, String((req.params as { areaId?: string }).areaId ?? '')))
  @ApiOperation({ tags: ['model-work'], summary: OPS.modelEntitiesMove.summary, description: OPS.modelEntitiesMove.description })
  @ApiParam(OPS.modelEntitiesMove.params.areaId)
  @ApiParam(OPS.modelEntitiesMove.params.entityId)
  @ApiHeader(OPS.modelEntitiesMove.params['Idempotency-Key'])
  @ApiBody({ schema: ref('EntityMoveRequest') })
  @ApiOkResponse({ description: '옮겼다', schema: ref('EntityMoveResult') })
  @HttpCode(200)
  @Post('areas/:areaId/entities/:entityId/move')
  move(
    @CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('entityId') entityId: string, @Headers('idempotency-key') key: string | undefined,
    @Body() body: unknown, @Req() req: FastifyRequest,
  ) {
    // Idempotency-Key — 응답 유실 뒤 판이 바뀐 재시도도 처음 이동 기록을 찾는 요청 키 범위(TP5102-02)
    return this.svc.move(me, areaId, entityId, body, origin(req), key ?? null);
  }
}

/** 참조 가져오기 후보(operationId modelRefs{핸들러}) */
@Controller()
export class ModelRefsController {
  constructor(private readonly svc: CrossAreaService) {}

  @Can('model.view')
  @Errors(...VIEW)
  @ApiOperation({ tags: ['model-work'], summary: OPS.modelRefsListCandidates.summary, description: OPS.modelRefsListCandidates.description })
  @ApiParam(OPS.modelRefsListCandidates.params.areaId)
  @ApiOkResponse({ description: '후보', schema: ref('RefCandidateList') })
  @Get('areas/:areaId/ref-candidates')
  listCandidates(@CurrentActor() me: Actor, @Param('areaId') areaId: string) {
    return this.svc.refCandidates(me, areaId);
  }
}
