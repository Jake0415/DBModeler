import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { OUTPUTS_OPS as OPS } from './outputs-contract.js';
import { OutputsService, type WriteOrigin } from './outputs.service.js';

export const VIEW = ['FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL'] as const;
export const origin = (req: FastifyRequest): WriteOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
const DDL_Q = ['basis', 'ver', 'snap', 'preset', 'scope', 'tables', 'comments', 'fk'] as const;

/**
 * DDL · 게이트 B · 준수율(T-P2-702) — 계약 조각 packages/api-client/contract/fragments/outputs.openapi.json 그대로(operationId = outputs{핸들러}).
 * 권한: 조회 = model.view + 그 영역 열람 범위, 내려받기 = out.export(모델러는 담당 시스템). 기준 사본 열람(결재 중 · 반려 · 회수)은 서비스(basis.ts)가 본다.
 * 가드(@Can) + 서비스 트랜잭션 안 재검사.
 */
@Controller()
export class OutputsController {
  constructor(private readonly svc: OutputsService) {}

  @Can('model.view')
  @Errors(...VIEW, 'VALIDATION_FORMAT')
  @ApiOperation({ tags: ['outputs'], summary: OPS.outputsGetDdl.summary, description: OPS.outputsGetDdl.description })
  @ApiParam(OPS.outputsGetDdl.params.areaId)
  @ApiQuery(OPS.outputsGetDdl.params.basis)
  @ApiQuery(OPS.outputsGetDdl.params.ver)
  @ApiQuery(OPS.outputsGetDdl.params.snap)
  @ApiQuery(OPS.outputsGetDdl.params.preset)
  @ApiQuery(OPS.outputsGetDdl.params.scope)
  @ApiQuery(OPS.outputsGetDdl.params.tables)
  @ApiQuery(OPS.outputsGetDdl.params.comments)
  @ApiQuery(OPS.outputsGetDdl.params.fk)
  @ApiOkResponse({ description: OPS.outputsGetDdl.ok.description, schema: ref('DdlView') })
  @Get('areas/:areaId/ddl')
  getDdl(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Query() q: Record<string, unknown>) {
    return this.svc.getDdl(me, areaId, q ?? {});
  }

  @Can('model.view')
  @Errors(...VIEW, 'VALIDATION_FORMAT')
  @ApiOperation({ tags: ['outputs'], summary: OPS.outputsGetDdlGate.summary, description: OPS.outputsGetDdlGate.description })
  @ApiParam(OPS.outputsGetDdlGate.params.areaId)
  @ApiQuery(OPS.outputsGetDdlGate.params.basis)
  @ApiQuery(OPS.outputsGetDdlGate.params.ver)
  @ApiQuery(OPS.outputsGetDdlGate.params.snap)
  @ApiQuery(OPS.outputsGetDdlGate.params.preset)
  @ApiQuery(OPS.outputsGetDdlGate.params.scope)
  @ApiQuery(OPS.outputsGetDdlGate.params.tables)
  @ApiQuery(OPS.outputsGetDdlGate.params.comments)
  @ApiQuery(OPS.outputsGetDdlGate.params.fk)
  @ApiOkResponse({ description: OPS.outputsGetDdlGate.ok.description, schema: ref('DdlGateView') })
  @Get('areas/:areaId/ddl/gate')
  getDdlGate(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Query() q: Record<string, unknown>) {
    return this.svc.getDdlGate(me, areaId, q ?? {});
  }

  @Can('out.export')
  @Errors(...VIEW, 'SESSION_ORIGIN_MISMATCH', 'FORBIDDEN_STALE_PERMISSION', 'VALIDATION_FORMAT', 'VALIDATION_REQUIRED_INPUT', 'CONFLICT_STATE', 'CONFLICT_STALE_REVISION', 'CONFLICT_GATE_BLOCKED')
  @ApiOperation({ tags: ['outputs'], summary: OPS.outputsDownloadDdl.summary, description: OPS.outputsDownloadDdl.description })
  @ApiParam(OPS.outputsDownloadDdl.params.areaId)
  @ApiBody({ required: true, schema: ref('DdlDownloadRequest') })
  @ApiOkResponse({ description: OPS.outputsDownloadDdl.ok.description, headers: OPS.outputsDownloadDdl.ok.headers as never, content: OPS.outputsDownloadDdl.ok.content as never })
  @HttpCode(200)
  @Post('areas/:areaId/ddl/download')
  async downloadDdl(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const f = await this.svc.downloadDdl(me, areaId, body, origin(req));
    void reply.header('Content-Type', f.contentType).header('Content-Disposition', f.disposition).header('X-Export-Id', f.exportId);
    return f.body;
  }

  @Can('model.view')
  @Errors(...VIEW, 'VALIDATION_FORMAT')
  @ApiOperation({ tags: ['outputs'], summary: OPS.outputsGetCompliance.summary, description: OPS.outputsGetCompliance.description })
  @ApiParam(OPS.outputsGetCompliance.params.areaId)
  @ApiQuery(OPS.outputsGetCompliance.params.basis)
  @ApiQuery(OPS.outputsGetCompliance.params.ver)
  @ApiQuery(OPS.outputsGetCompliance.params.snap)
  @ApiOkResponse({ description: OPS.outputsGetCompliance.ok.description, schema: ref('Compliance') })
  @Get('areas/:areaId/compliance')
  getCompliance(@CurrentActor() me: Actor, @Param('areaId') areaId: string, @Query() q: Record<string, unknown>) {
    return this.svc.getCompliance(me, areaId, q ?? {});
  }
}

export { DDL_Q };
