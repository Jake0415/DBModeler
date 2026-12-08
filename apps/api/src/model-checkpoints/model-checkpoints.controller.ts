import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyScope } from '../common/idempotency.interceptor.js';
import { ref } from '../openapi/schemas.js';
import { MODEL_CHECKPOINTS_OPS as OPS } from './model-checkpoints-contract.js';
import { ModelCheckpointsService, type RestoreOrigin } from './model-checkpoints.service.js';

const origin = (req: FastifyRequest): RestoreOrigin => ({
  ip: req.ip ?? null, rev: req.session?.rev ?? null,
  ua: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 500) : null, requestId: typeof req.id === 'string' ? req.id : null,
});
const p = <K extends keyof typeof OPS>(op: K) => OPS[op].params as unknown as Record<string, never>;
const VIEW = ['FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL'] as const;
const BASE = '/areas/:areaId/versions/:ver/checkpoints';

/**
 * 작업본 시점(T-P2-406kb) — 계약 조각 packages/api-client/contract/fragments/model-checkpoints.openapi.json 그대로(406k).
 * 권한: 목록 · 조회 · 변경자 = model.view(열람 범위), 되돌리기 = model.edit(담당 시스템). 가드(@Can) + 서비스 재검사.
 * 되돌리기는 Idempotency-Key 필수(공용 인터셉터 — 같은 키 재요청 = 첫 응답 · 다른 본문 409). 차지 · 재생 전에 영역 범위를 지금 DB로 본다.
 */
@Controller()
export class ModelCheckpointsController {
  constructor(private readonly svc: ModelCheckpointsService) {}

  @Can('model.view')
  @Errors(...VIEW)
  @ApiOperation({ tags: ['model-checkpoints'], summary: OPS.modelCheckpointsList.summary, description: OPS.modelCheckpointsList.description })
  @ApiParam(p('modelCheckpointsList').areaId)
  @ApiParam(p('modelCheckpointsList').ver)
  @ApiQuery(p('modelCheckpointsList').cursor)
  @ApiQuery(p('modelCheckpointsList').limit)
  @ApiOkResponse({ description: OPS.modelCheckpointsList.ok.description, schema: ref('ModelCheckpointList') })
  @Get(BASE.slice(1))
  list(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Query() q: Record<string, unknown>) {
    return this.svc.list(me, areaId, ver, q ?? {});
  }

}

/**
 * 시점 하나(조회 · 변경자 · 되돌리기) — operationId 접두사가 목록(modelCheckpoints)과 달라(조각: modelCheckpoint{Get|Changes|Restore}) 컨트롤러를 나눈다(operationId = 컨트롤러 이름 + 핸들러).
 */
@Controller()
export class ModelCheckpointController {
  constructor(private readonly svc: ModelCheckpointsService) {}

  @Can('model.view')
  @Errors(...VIEW)
  @ApiOperation({ tags: ['model-checkpoints'], summary: OPS.modelCheckpointGet.summary, description: OPS.modelCheckpointGet.description })
  @ApiParam(p('modelCheckpointGet').areaId)
  @ApiParam(p('modelCheckpointGet').ver)
  @ApiParam(p('modelCheckpointGet').cpId)
  @ApiOkResponse({ description: OPS.modelCheckpointGet.ok.description, schema: ref('ModelCheckpointDetail') })
  @Get(`${BASE.slice(1)}/:cpId`)
  get(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Param('cpId') cpId: string) {
    return this.svc.get(me, areaId, ver, cpId);
  }

  @Can('model.view')
  @Errors(...VIEW)
  @ApiOperation({ tags: ['model-checkpoints'], summary: OPS.modelCheckpointChanges.summary, description: OPS.modelCheckpointChanges.description })
  @ApiParam(p('modelCheckpointChanges').areaId)
  @ApiParam(p('modelCheckpointChanges').ver)
  @ApiParam(p('modelCheckpointChanges').cpId)
  @ApiOkResponse({ description: OPS.modelCheckpointChanges.ok.description, schema: ref('ModelCheckpointChanges') })
  @Get(`${BASE.slice(1)}/:cpId/changes`)
  changes(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Param('cpId') cpId: string) {
    return this.svc.changes(me, areaId, ver, cpId);
  }

  @Can('model.edit')
  @Errors('FORBIDDEN_SCOPE', 'FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_REQUIRED_SELECT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED',
    'LOCK_HELD', 'CONFLICT_STATE', 'CONFLICT_FROZEN', 'CONFLICT_DUPLICATE', 'RESTORE_PLAN_CHANGED', 'SERVER_INTERNAL', 'SERVER_UNAVAILABLE', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['model-checkpoints'], summary: OPS.modelCheckpointRestore.summary, description: OPS.modelCheckpointRestore.description })
  @ApiParam(p('modelCheckpointRestore').areaId)
  @ApiParam(p('modelCheckpointRestore').ver)
  @ApiParam(p('modelCheckpointRestore').cpId)
  @ApiHeader(p('modelCheckpointRestore')['Idempotency-Key'])
  @IdempotencyScope(({ moduleRef, req, actor }) => moduleRef.get(ModelCheckpointsService, { strict: false }).assertScope(actor, (req.params as { areaId: string }).areaId))
  @ApiBody({ required: true, schema: ref('CheckpointRestoreBody') })
  @ApiResponse({ status: 409, description: '충돌', schema: ref('CheckpointRestoreConflict') })
  @ApiOkResponse({ description: OPS.modelCheckpointRestore.ok.description, schema: ref('CheckpointRestoreResult') })
  @HttpCode(200)
  @Post(`${BASE.slice(1)}/:cpId/restore`)
  restore(
    @CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Param('cpId') cpId: string,
    @Headers('idempotency-key') key: string, @Body() body: unknown, @Req() req: FastifyRequest,
  ) {
    return this.svc.restore(me, areaId, ver, cpId, key, body, origin(req));
  }
}
