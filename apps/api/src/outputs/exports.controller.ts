import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBody, ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ERD_RENDER_TOKEN_HEADER, ERD_RENDER_TOKEN_PARAM, type Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Public } from '../auth/perm-meta.js';
import { Errors } from '../common/error-meta.js';
import { maybeGzipJson } from '../common/json-gzip.js';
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
  @Errors(...VIEW, 'SESSION_ORIGIN_MISMATCH', 'FORBIDDEN_STALE_PERMISSION', 'VALIDATION_FORMAT', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_REQUIRED_SELECT', 'CONFLICT_STATE', 'CONFLICT_DUPLICATE')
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

  /**
   * 렌더 입력(D-095 ③ · D-096) — 세션 없이 일회 토큰만으로. worker가 여는 web 인쇄 전용 화면이 부른다. 응답은 저장하지 않는다(no-store).
   * 토큰은 요청 헤더 X-NeoDB-Render-Token으로만(F-1054 · D-098) — 쿼리 rt는 받지 않는다(400 tokenInQuery: worker · web · api는 함께 배포되므로 옛 주소를 받을 까닭이 없고,
   * 요청 줄에 드러난 토큰은 쓰지 않는다).
   */
  @Public()
  @Errors('AUTH_REQUIRED', 'NOT_FOUND', 'CONFLICT_STATE', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['outputs'], summary: OPS.exportsRenderInput.summary, description: OPS.exportsRenderInput.description })
  @ApiParam(OPS.exportsRenderInput.params.id)
  @ApiHeader(OPS.exportsRenderInput.params['X-NeoDB-Render-Token'])
  @ApiOkResponse({ description: OPS.exportsRenderInput.ok.description, schema: ref('ErdRenderInput') })
  @Get('exports/:id/render-input')
  async renderInput(@Param('id') id: string, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    void reply.header('Cache-Control', 'no-store');
    const q = req.query as Record<string, unknown> | undefined;
    const tok = req.headers[ERD_RENDER_TOKEN_HEADER.toLowerCase()];
    // 사본 본문이 큰 모델(수 MB ~ 10MB대)은 gzip으로 보낸다(F-1036 — 본문 JSON은 같고 전송만 줄인다)
    return maybeGzipJson(await this.svc.renderInput(id, tok, q !== undefined && q !== null && Object.hasOwn(q, ERD_RENDER_TOKEN_PARAM)), req.headers['accept-encoding'], reply);
  }
}
