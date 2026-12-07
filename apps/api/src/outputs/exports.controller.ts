import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBody, ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyScope } from '../common/idempotency.interceptor.js';
import { ref } from '../openapi/schemas.js';
import { OUTPUTS_OPS as OPS } from './outputs-contract.js';
import { origin, VIEW } from './outputs.controller.js';
import { ExportsService } from './exports.service.js';

/**
 * 산출물 기록 · 테이블 정의서(T-P2-702) — 계약 조각 outputs.openapi.json 그대로(operationId = exports{핸들러}).
 * 만들기 = out.export(작업 줄 = outputs.exports 행 queued — worker가 만든다), 목록 · 상세 = model.view + 열람 범위, 파일 받기 = out.export + 받을 때마다 감사.
 */
@Controller()
export class ExportsController {
  constructor(private readonly svc: ExportsService) {}

  @Can('out.export')
  @Errors(...VIEW, 'SESSION_ORIGIN_MISMATCH', 'FORBIDDEN_STALE_PERMISSION', 'VALIDATION_FORMAT', 'VALIDATION_REQUIRED_INPUT', 'CONFLICT_STATE', 'CONFLICT_DUPLICATE')
  @IdempotencyScope(({ req, actor, moduleRef }) => moduleRef.get(ExportsService, { strict: false }).assertCreateScope(actor, String((req.params as { areaId?: string }).areaId ?? '')))
  @ApiOperation({ tags: ['outputs'], summary: OPS.exportsCreate.summary, description: OPS.exportsCreate.description })
  @ApiParam(OPS.exportsCreate.params.areaId)
  @ApiHeader(OPS.exportsCreate.params['Idempotency-Key'])
  @ApiBody({ required: true, schema: ref('ExportCreate') })
  @ApiAcceptedResponse({ description: OPS.exportsCreate.ok.description, schema: ref('Export') })
  @HttpCode(202)
  @Post('areas/:areaId/exports')
  create(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.create(me, areaId, body, origin(req));
  }

  @Can('model.view')
  @Errors(...VIEW)
  @ApiOperation({ tags: ['outputs'], summary: OPS.exportsList.summary, description: OPS.exportsList.description })
  @ApiParam(OPS.exportsList.params.areaId)
  @ApiQuery(OPS.exportsList.params.cursor)
  @ApiQuery(OPS.exportsList.params.limit)
  @ApiOkResponse({ description: OPS.exportsList.ok.description, schema: ref('ExportPage') })
  @Get('areas/:areaId/exports')
  list(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Query() q: Record<string, unknown>) {
    return this.svc.list(me, areaId, q ?? {});
  }

  @Can('model.view')
  @Errors(...VIEW)
  @ApiOperation({ tags: ['outputs'], summary: OPS.exportsGet.summary, description: OPS.exportsGet.description })
  @ApiParam(OPS.exportsGet.params.id)
  @ApiOkResponse({ description: OPS.exportsGet.ok.description, schema: ref('Export') })
  @Get('exports/:id')
  get(@CurrentActor() me: Actor, @Param('id') id: string) {
    return this.svc.get(me, id);
  }

  @Can('out.export')
  @Errors(...VIEW, 'FORBIDDEN_STALE_PERMISSION', 'CONFLICT_STATE')
  @ApiOperation({ tags: ['outputs'], summary: OPS.exportsDownloadFile.summary, description: OPS.exportsDownloadFile.description })
  @ApiParam(OPS.exportsDownloadFile.params.id)
  @ApiOkResponse({ description: OPS.exportsDownloadFile.ok.description, headers: OPS.exportsDownloadFile.ok.headers as never, content: OPS.exportsDownloadFile.ok.content as never })
  @Get('exports/:id/file')
  async downloadFile(@CurrentActor() me: Actor, @Param('id') id: string, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const f = await this.svc.downloadFile(me, id, origin(req));
    void reply.header('Content-Type', f.contentType).header('Content-Disposition', f.disposition);
    if (f.bytes !== null) void reply.header('Content-Length', String(f.bytes));
    return f.body;
  }
}
