import { Controller, Delete, Get, Param, Put, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import type { WriteOrigin } from '../model-imports/access.js';
import { ENTITY_LIBRARY_OPS as OPS } from './entity-library-contract.js';
import { EntityLibraryService } from './entity-library.service.js';

const origin = (req: FastifyRequest): WriteOrigin => ({
  ip: req.ip ?? null, rev: req.session?.rev ?? null,
  ua: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 500) : null, requestId: typeof req.id === 'string' ? req.id : null,
});
// 등록 · 해제 공통 — 참조 · 지운 엔터티 400 VALIDATION_FORMAT · 보관 영역 409 CONFLICT_STATE archived(TP5404-01 · 03)
const WRITE = ['FORBIDDEN_SCOPE', 'FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'LOCK_HELD', 'CONFLICT_FROZEN', 'CONFLICT_STATE', 'SERVER_UNAVAILABLE', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED'] as const;

/**
 * 공통 엔터티 라이브러리(T-P5-404) — 계약 조각 model-w2(T-P5-402) operation 3개. operationId = model{핸들러}(컨트롤러 이름 ModelController).
 * 목록 = model.view + 시스템 열람 범위, 등록 · 해제 = 원본 영역 model.edit(가드 + 서비스 재검사 — D-169 ①).
 */
@Controller()
export class ModelController {
  constructor(private readonly svc: EntityLibraryService) {}

  @Can('model.view')
  @Errors('FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['model-w2'], summary: OPS.modelListEntityLibrary.summary, description: OPS.modelListEntityLibrary.description })
  @ApiParam(OPS.modelListEntityLibrary.params.code)
  @ApiOkResponse({ description: '라이브러리(사용처 많은 순 → 이름)', schema: ref('EntityLibrary') })
  @Get('systems/:code/entity-library')
  listEntityLibrary(@CurrentActor() me: Actor, @Param('code') code: string) {
    return this.svc.list(me, code);
  }

  @Can('model.edit')
  @Errors(...WRITE)
  @ApiOperation({ tags: ['model-w2'], summary: OPS.modelRegisterLibraryEntity.summary, description: OPS.modelRegisterLibraryEntity.description })
  @ApiParam(OPS.modelRegisterLibraryEntity.params.areaId)
  @ApiParam(OPS.modelRegisterLibraryEntity.params.entityId)
  @ApiOkResponse({ description: '등록함(이미 등록이면 지금 상태)', schema: ref('LibraryRegisterResult') })
  @Put('areas/:areaId/entity-library/:entityId')
  registerLibraryEntity(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('entityId') entityId: string, @Req() req: FastifyRequest) {
    return this.svc.setLib(me, areaId, entityId, true, origin(req));
  }

  @Can('model.edit')
  @Errors(...WRITE, 'LIBRARY_IN_USE')
  @ApiOperation({ tags: ['model-w2'], summary: OPS.modelUnregisterLibraryEntity.summary, description: OPS.modelUnregisterLibraryEntity.description })
  @ApiParam(OPS.modelUnregisterLibraryEntity.params.areaId)
  @ApiParam(OPS.modelUnregisterLibraryEntity.params.entityId)
  @ApiOkResponse({ description: '해제함(이미 해제면 지금 상태)', schema: ref('LibraryRegisterResult') })
  @Delete('areas/:areaId/entity-library/:entityId')
  unregisterLibraryEntity(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('entityId') entityId: string, @Req() req: FastifyRequest) {
    return this.svc.setLib(me, areaId, entityId, false, origin(req));
  }
}
