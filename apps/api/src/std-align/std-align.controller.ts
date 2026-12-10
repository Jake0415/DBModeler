import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBody, ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyScope } from '../common/idempotency.interceptor.js';
import { ref } from '../openapi/schemas.js';
import type { WriteOrigin } from '../model-imports/access.js';
import { STD_ALIGN_OPS as OPS } from './std-align-contract.js';
import { StdAlignService } from './std-align.service.js';

const origin = (req: FastifyRequest): WriteOrigin => ({
  ip: req.ip ?? null, rev: req.session?.rev ?? null,
  ua: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 500) : null, requestId: typeof req.id === 'string' ? req.id : null,
});
const p = <K extends keyof typeof OPS>(op: K) => OPS[op].params as unknown as Record<string, never>;
const READ = ['FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_UNAVAILABLE'] as const;
const DECIDE = [...READ, 'FORBIDDEN_STALE_PERMISSION', 'SESSION_ORIGIN_MISMATCH', 'VALIDATION_REQUIRED_INPUT'] as const;

/**
 * 표준 맞추기(T-P2-503b) — 계약 조각 packages/api-client/contract/fragments/std-align.openapi.json 그대로(operationId = stdAlign{핸들러} · judgeProjectionRebuild).
 * 권한: 목록 model.view(열람 범위) · 미리보기 · 적용 · 이름 판정 model.edit(담당 시스템) · 재구축 settings. 가드(@Can) + 서비스 재검사.
 * 적용은 Idempotency-Key(공용 인터셉터 — 같은 키 재시도 = 같은 응답 · collab에 한 번만, 다른 본문 · 처리 중 409). 차지 · 재생 전에 영역 범위를 지금 DB로 본다.
 */
@Controller()
export class StdAlignController {
  constructor(private readonly svc: StdAlignService) {}

  @Can('model.view')
  @Errors(...READ)
  @ApiOperation({ tags: ['std-align'], summary: OPS.stdAlignList.summary, description: OPS.stdAlignList.description })
  @ApiParam(p('stdAlignList').areaId)
  @ApiParam(p('stdAlignList').ver)
  @ApiQuery(p('stdAlignList').st)
  @ApiQuery(p('stdAlignList').entityId)
  @ApiQuery(p('stdAlignList').importId)
  @ApiQuery(p('stdAlignList').q)
  @ApiQuery(p('stdAlignList').cursor)
  @ApiQuery(p('stdAlignList').limit)
  @ApiOkResponse({ description: OPS.stdAlignList.ok.description, schema: ref('StdAlignList') })
  @Get('areas/:areaId/versions/:ver/std-align')
  list(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Query() q: Record<string, unknown>) {
    return this.svc.list(me, areaId, ver, q ?? {});
  }

  @Can('model.edit')
  @Errors(...DECIDE, 'LOCK_HELD', 'CONFLICT_STATE')
  @ApiOperation({ tags: ['std-align'], summary: OPS.stdAlignPreview.summary, description: OPS.stdAlignPreview.description })
  @ApiParam(p('stdAlignPreview').areaId)
  @ApiParam(p('stdAlignPreview').ver)
  @ApiBody({ required: true, schema: ref('StdAlignPreviewRequest') })
  @ApiResponse({ status: 409, description: '충돌', schema: ref('StdAlignPreviewConflict') })
  @ApiOkResponse({ description: OPS.stdAlignPreview.ok.description, schema: ref('StdAlignPreview') })
  @HttpCode(200)
  @Post('areas/:areaId/versions/:ver/std-align/preview')
  preview(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.preview(me, areaId, ver, body, origin(req));
  }

  @Can('model.edit')
  @Errors(...DECIDE, 'LOCK_HELD', 'CONFLICT_STATE', 'CONFLICT_FROZEN', 'CONFLICT_DUPLICATE', 'ALIGN_BASIS_CHANGED', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['std-align'], summary: OPS.stdAlignApply.summary, description: OPS.stdAlignApply.description })
  @ApiParam(p('stdAlignApply').areaId)
  @ApiParam(p('stdAlignApply').ver)
  @ApiHeader(p('stdAlignApply')['Idempotency-Key'])
  @IdempotencyScope(({ moduleRef, req, actor }) => moduleRef.get(StdAlignService, { strict: false }).assertScope(actor, (req.params as { areaId: string; ver: string }).areaId, 'model.edit', (req.params as { ver: string }).ver))
  @ApiBody({ required: true, schema: ref('StdAlignApplyRequest') })
  @ApiResponse({ status: 409, description: '충돌', schema: ref('StdAlignApplyConflict') })
  @ApiOkResponse({ description: OPS.stdAlignApply.ok.description, schema: ref('StdAlignResult') })
  @HttpCode(200)
  @Post('areas/:areaId/versions/:ver/std-align/apply')
  apply(
    @CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Headers('idempotency-key') key: string,
    @Body() body: unknown, @Req() req: FastifyRequest,
  ) {
    return this.svc.apply(me, areaId, ver, key, body, origin(req));
  }

  @Can('model.edit')
  @Errors(...DECIDE)
  @ApiOperation({ tags: ['std-align'], summary: OPS.stdAlignJudgeNames.summary, description: OPS.stdAlignJudgeNames.description })
  @ApiParam(p('stdAlignJudgeNames').areaId)
  @ApiParam(p('stdAlignJudgeNames').ver)
  @ApiBody({ required: true, schema: ref('StdAlignJudgeRequest') })
  @ApiOkResponse({ description: OPS.stdAlignJudgeNames.ok.description, schema: ref('StdAlignJudgeResult') })
  @HttpCode(200)
  @Post('areas/:areaId/versions/:ver/std-align/judge')
  judgeNames(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.judgeNames(me, areaId, ver, body, origin(req));
  }
}

/** 판정 투영 재구축 요청(설계 §13.3 ‘전체 재구축 명령’ · operationId judgeProjectionRebuild) — 표시만, 처리는 502 worker */
@Controller()
export class JudgeProjectionController {
  constructor(private readonly svc: StdAlignService) {}

  @Can('settings')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'SESSION_ORIGIN_MISMATCH', 'NOT_FOUND', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['std-align'], summary: OPS.judgeProjectionRebuild.summary, description: OPS.judgeProjectionRebuild.description })
  @ApiBody({ required: false, schema: ref('JudgeRebuildRequest') })
  @ApiAcceptedResponse({ description: OPS.judgeProjectionRebuild.ok.description, schema: ref('JudgeRebuildAccepted') })
  @HttpCode(202)
  @Post('judge-projection/rebuild')
  rebuild(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.rebuild(me, body, origin(req));
  }
}
