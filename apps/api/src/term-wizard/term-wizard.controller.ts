import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Post, Put, Res } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { TERM_WIZARD_OPS as OPS, TERM_WIZARD_PARAMS as P } from './term-wizard-contract.js';
import type { DraftRow } from './term-wizard.sql.js';
import { TermWizardService } from './term-wizard.service.js';

const READ = ['FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_FORMAT', 'SERVER_INTERNAL'] as const;
/** 응답 rev를 ETag로도 — 다음 저장의 If-Match */
const withEtag = async (reply: FastifyReply, p: Promise<DraftRow>): Promise<DraftRow> => {
  const r = await p;
  void reply.header('ETag', String(r.rev));
  return r;
};

/** 용어 자동분석(T-P3-602b) — 계약 조각 term-analysis.openapi.json 그대로(operationId termAnalysisRun) */
@Controller()
export class TermAnalysisController {
  constructor(private readonly svc: TermWizardService) {}

  @Can('model.view')
  @Errors(...READ, 'SESSION_ORIGIN_MISMATCH', 'VALIDATION_MALFORMED', 'SERVER_UNAVAILABLE')
  @ApiOperation({ tags: ['term-analysis'], ...OPS.termAnalysisRun })
  @ApiParam(P.areaId)
  @ApiParam(P.ver)
  @ApiBody({ required: true, schema: ref('TermAnalysisRequest') })
  @ApiOkResponse({ description: '분석 결과', schema: ref('TermAnalysis') })
  @HttpCode(200)
  @Post('areas/:areaId/versions/:ver/term-analysis')
  run(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Param('ver') ver: string, @Body() body: unknown) {
    return this.svc.run(me, areaId, ver, body);
  }
}

/** 저장한 분석 — 자기 것만(operationId termDraft{핸들러}) */
@Controller('areas/:areaId/term-draft')
export class TermDraftController {
  constructor(private readonly svc: TermWizardService) {}

  @Can('model.view')
  @Errors(...READ)
  @ApiOperation({ tags: ['term-analysis'], ...OPS.termDraftGet })
  @ApiParam(P.areaId)
  @ApiOkResponse({ description: '저장한 분석', schema: ref('TermDraftSaved') })
  @ApiNoContentResponse({ description: '저장한 분석 없음' })
  @Get()
  async get(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Res({ passthrough: true }) reply: FastifyReply): Promise<DraftRow | undefined> {
    const r = await this.svc.getDraft(me, areaId);
    if (r) return withEtag(reply, Promise.resolve(r));
    void reply.code(204);
    return undefined;
  }

  @Can('model.view')
  @Errors(...READ, 'SESSION_ORIGIN_MISMATCH', 'VALIDATION_MALFORMED', 'VALIDATION_REQUIRED_INPUT', 'CONFLICT_STALE_REVISION')
  @ApiOperation({ tags: ['term-analysis'], ...OPS.termDraftSave })
  @ApiParam(P.areaId)
  @ApiHeader(P.ifMatch)
  @ApiBody({ required: true, schema: ref('TermDraft') })
  @ApiOkResponse({ description: '저장함', schema: ref('TermDraftSaved') })
  @Put()
  save(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.saveDraft(me, areaId, ifMatch, body));
  }

  @Can('model.view')
  @Errors('SESSION_ORIGIN_MISMATCH', 'VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['term-analysis'], ...OPS.termDraftDelete })
  @ApiParam(P.areaId)
  @ApiNoContentResponse({ description: '지움' })
  @HttpCode(204)
  @Delete()
  delete(@CurrentActor() me: Actor, @Param('areaId') areaId: string): Promise<void> {
    return this.svc.removeDraft(me, areaId);
  }
}
