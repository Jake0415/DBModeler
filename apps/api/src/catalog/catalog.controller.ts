import { Body, Controller, Get, Headers, HttpCode, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyReplay, IdempotencyScope } from '../common/idempotency.interceptor.js';
import { ref } from '../openapi/schemas.js';
import { CATALOG_OPS as OPS } from './catalog-contract.js';
import { CatalogService, type WriteOrigin } from './catalog.service.js';

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev(잠근 뒤 실행자 재확인) */
const origin = (req: FastifyRequest): WriteOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
/** 응답 rev를 ETag로도(api-client가 다음 변경 요청의 If-Match로 쓴다) */
const withEtag = async <T extends { rev: number }>(reply: FastifyReply, p: Promise<T>): Promise<T> => {
  const r = await p;
  void reply.header('ETag', String(r.rev));
  return r;
};

/**
 * 시스템(T-P2-404) — 목록 · 상세 · 등록 · 정보 · 명명 템플릿 · 모델 확정 최종 승인 칸 · 명명 미리보기.
 * 계약 조각 packages/api-client/contract/fragments/catalog.openapi.json 그대로(operationId = catalog{핸들러}).
 * 권한: 조회 · 미리보기 model.view(역할 * · 조회 범위), 등록 · 수정 settings(Admin · 기관). 가드(@Can) + 서비스 실행 직전 대상 시스템까지 재검사.
 */
@Controller('systems')
export class CatalogController {
  constructor(private readonly svc: CatalogService) {}

  @Can('model.view')
  @Errors('VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['catalog'], summary: OPS.catalogListSystems.summary, description: OPS.catalogListSystems.description })
  @ApiQuery(OPS.catalogListSystems.params.cursor)
  @ApiQuery(OPS.catalogListSystems.params.limit)
  @ApiOkResponse({ description: '시스템 한 페이지 — 담당 시스템 먼저 → 이름(한국어 순) → 코드(R-18)', schema: ref('SystemPage') })
  @Get()
  listSystems(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>) {
    return this.svc.listSystems(me, query ?? {});
  }

  @Can('settings')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_REQUIRED_SELECT', 'VALIDATION_FORMAT', 'CONFLICT_DUPLICATE', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['catalog'], summary: OPS.catalogCreateSystem.summary, description: OPS.catalogCreateSystem.description })
  @ApiHeader(OPS.catalogCreateSystem.params['Idempotency-Key'])
  @ApiBody({ schema: ref('SystemCreate') })
  @ApiCreatedResponse({ description: '등록함', schema: ref('System') })
  @Post()
  createSystem(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.createSystem(me, body, origin(req)));
  }

  @Can('model.view')
  @Errors('FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['catalog'], summary: OPS.catalogGetSystem.summary, description: OPS.catalogGetSystem.description })
  @ApiParam(OPS.catalogGetSystem.params.code)
  @ApiOkResponse({ description: '시스템', schema: ref('System') })
  @Get(':code')
  getSystem(@CurrentActor() me: Actor, @Param('code') code: string, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.getSystem(me, code));
  }

  @Can('settings')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'NOT_FOUND', 'CONFLICT_DUPLICATE', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['catalog'], summary: OPS.catalogUpdateSystem.summary, description: OPS.catalogUpdateSystem.description })
  @ApiParam(OPS.catalogUpdateSystem.params.code)
  @ApiHeader(OPS.catalogUpdateSystem.params['If-Match'])
  @ApiBody({ schema: ref('SystemUpdate') })
  @ApiOkResponse({ description: '저장함(바뀐 것이 없으면 저장 · 감사 없이 지금 값)', schema: ref('System') })
  @Patch(':code')
  updateSystem(
    @CurrentActor() me: Actor, @Param('code') code: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown,
    @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return withEtag(reply, this.svc.updateSystem(me, code, ifMatch, body, origin(req)));
  }

  @Can('model.view')
  @Errors('FORBIDDEN_SCOPE', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['catalog'], summary: OPS.catalogPreviewNaming.summary, description: OPS.catalogPreviewNaming.description })
  @ApiParam(OPS.catalogPreviewNaming.params.code)
  @ApiBody({ schema: ref('NamingPreviewRequest') })
  @ApiOkResponse({ description: '미리보기(저장 없음)', schema: ref('NamingPreview') })
  @HttpCode(200)
  @Post(':code/naming-preview')
  previewNaming(@CurrentActor() me: Actor, @Param('code') code: string, @Body() body: unknown) {
    return this.svc.previewNaming(me, code, body);
  }
}

/**
 * 업무 영역(T-P2-404) — 목록 · 상세 · 만들기(area.create) · 이름 · 설명 · 담당(area.info). 옮기기 · 복제 · 중지 · 삭제(area.manage)는 W1 밖.
 * operationId = areas{핸들러}.
 */
@Controller()
export class AreasController {
  constructor(private readonly svc: CatalogService) {}

  @Can('model.view')
  @Errors('FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasList.summary, description: OPS.areasList.description })
  @ApiParam(OPS.areasList.params.code)
  @ApiQuery(OPS.areasList.params.cursor)
  @ApiQuery(OPS.areasList.params.limit)
  @ApiQuery(OPS.areasList.params.bad)
  @ApiOkResponse({ description: '영역 한 페이지 — 이름(한국어 순) → id', schema: ref('AreaPage') })
  @Get('systems/:code/areas')
  list(@CurrentActor() me: Actor, @Param('code') code: string, @Query() query: Record<string, unknown>) {
    return this.svc.listAreas(me, code, query ?? {});
  }

  @Can('area.create')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'FORBIDDEN_SCOPE', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'NOT_FOUND', 'CONFLICT_DUPLICATE', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasCreate.summary })
  @ApiParam(OPS.areasCreate.params.code)
  @ApiHeader(OPS.areasCreate.params['Idempotency-Key'])
  // 같은 키 재생 · 차지 전에 대상 시스템 범위를 다시 본다(TP2011-01 — 담당을 잃으면 저장된 201을 다시 주지 않고 403 FORBIDDEN_SCOPE)
  @IdempotencyScope(({ moduleRef, req, actor }) =>
    moduleRef.get(CatalogService, { strict: false }).assertAreaCreateScope(actor, (req.params as { code?: string } | undefined)?.code ?? ''))
  // 재생 본문의 모델 칸(ownerName · tables · 작성 상태 등)은 지금 model.view 판정으로 다시(F-724)
  @IdempotencyReplay(({ moduleRef, actor, body }) => moduleRef.get(CatalogService, { strict: false }).replayArea(actor, body))
  @ApiBody({ schema: ref('AreaCreate') })
  @ApiCreatedResponse({ description: '만듦 — 모델 버전 ver 1 · edit', schema: ref('Area') })
  @Post('systems/:code/areas')
  create(
    @CurrentActor() me: Actor, @Param('code') code: string, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return withEtag(reply, this.svc.createArea(me, code, body, origin(req)));
  }

  @Can('model.view')
  @Errors('FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasGet.summary, description: OPS.areasGet.description })
  @ApiParam(OPS.areasGet.params.areaId)
  @ApiOkResponse({ description: '업무 영역', schema: ref('Area') })
  @Get('areas/:areaId')
  get(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.getArea(me, areaId));
  }

  @Can('area.info')
  @Errors('FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasListModelerCandidates.summary, description: OPS.areasListModelerCandidates.description })
  @ApiParam(OPS.areasListModelerCandidates.params.areaId)
  @ApiOkResponse({ description: '후보 목록', schema: ref('ModelerCandidateList') })
  @Get('areas/:areaId/modeler-candidates')
  listModelerCandidates(@CurrentActor() me: Actor, @Param('areaId') areaId: string) {
    return this.svc.modelerCandidates(me, areaId);
  }

  @Can('area.info')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'FORBIDDEN_SCOPE', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'NOT_FOUND', 'CONFLICT_STALE_REVISION', 'CONFLICT_DUPLICATE', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['areas'], summary: OPS.areasUpdateInfo.summary })
  @ApiParam(OPS.areasUpdateInfo.params.areaId)
  @ApiHeader(OPS.areasUpdateInfo.params['If-Match'])
  @ApiBody({ schema: ref('AreaUpdate') })
  @ApiOkResponse({ description: '저장함(바뀐 것이 없으면 저장 없이 지금 값)', schema: ref('Area') })
  @Patch('areas/:areaId')
  updateInfo(
    @CurrentActor() me: Actor, @Param('areaId') areaId: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown,
    @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return withEtag(reply, this.svc.updateArea(me, areaId, ifMatch, body, origin(req)));
  }
}

/** 시스템 타입 매핑(T-P2-404) — 조회 model.view · 수정 type.map(DA · 담당 시스템 · 사유 · 감사). operationId = types{핸들러} */
@Controller('systems/:code/type-map')
export class TypesController {
  constructor(private readonly svc: CatalogService) {}

  @Can('model.view')
  @Errors('FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['types'], summary: OPS.typesGetSystemMap.summary, description: OPS.typesGetSystemMap.description })
  @ApiParam(OPS.typesGetSystemMap.params.code)
  @ApiOkResponse({ description: '시스템 타입 매핑', schema: ref('SystemTypeMap') })
  @Get()
  getSystemMap(@CurrentActor() me: Actor, @Param('code') code: string, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.getTypeMap(me, code));
  }

  @Can('type.map')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'FORBIDDEN_SCOPE', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'NOT_FOUND', 'CONFLICT_STALE_REVISION', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['types'], summary: OPS.typesUpdateSystemMap.summary })
  @ApiParam(OPS.typesUpdateSystemMap.params.code)
  @ApiHeader(OPS.typesUpdateSystemMap.params['If-Match'])
  @ApiBody({ schema: ref('TypeMapUpdate') })
  @ApiOkResponse({ description: '저장함', schema: ref('SystemTypeMap') })
  @Put()
  updateSystemMap(
    @CurrentActor() me: Actor, @Param('code') code: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown,
    @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return withEtag(reply, this.svc.updateTypeMap(me, code, ifMatch, body, origin(req)));
  }
}
