import { Body, Controller, Get, Headers, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { DICT_PUBLISH_OPS as OPS } from '../dict/dict-publish-contract.js';
import { ref } from '../openapi/schemas.js';
import { PublicationsService } from './publications.service.js';

/** 공표 차수(T-P3-202b · FB-6) — 계약 조각 dict-publish.openapi.json. 조회 dict.view · 공표 dict.publish */
@Controller()
export class PublicationsController {
  constructor(private readonly svc: PublicationsService) {}

  @Can('dict.view')
  @Errors('SERVER_INTERNAL')
  @ApiOperation({ tags: ['publications'], summary: OPS.publicationsGetState.summary, description: OPS.publicationsGetState.description })
  @ApiOkResponse({ description: OPS.publicationsGetState.ok.description, headers: OPS.publicationsGetState.ok.headers as never, schema: ref('PublicationState') })
  @Get('publication-state')
  async getState(@CurrentActor() me: Actor, @Res({ passthrough: true }) reply: FastifyReply) {
    const s = await this.svc.state(me);
    void reply.header('ETag', String(s.round));
    return s;
  }

  @Can('dict.view')
  @Errors('VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['publications'], summary: OPS.publicationsList.summary, description: OPS.publicationsList.description })
  @ApiQuery(OPS.publicationsList.params.cursor)
  @ApiQuery(OPS.publicationsList.params.limit)
  @ApiOkResponse({ description: OPS.publicationsList.ok.description, schema: ref('PublicationPage') })
  @Get('publications')
  list(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>) {
    return this.svc.list(me, query ?? {});
  }

  @Can('dict.publish')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'SERVER_AUDIT_FAILED', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'CONFLICT_DUPLICATE', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['publications'], summary: OPS.publicationsCreate.summary, description: OPS.publicationsCreate.description })
  @ApiHeader(OPS.publicationsCreate.params['If-Match'])
  @ApiHeader(OPS.publicationsCreate.params['Idempotency-Key'])
  @ApiBody({ required: true, schema: ref('PublishRequest') })
  @ApiCreatedResponse({ description: OPS.publicationsCreate.ok.description, schema: ref('Publication') })
  @ApiResponse({ status: 409, description: '충돌', schema: ref('PublishConflict') })
  @Post('publications')
  create(@CurrentActor() me: Actor, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.create(me, ifMatch, body, { ip: req.ip ?? null, rev: req.session?.rev ?? null });
  }

  @Can('dict.view')
  @Errors('NOT_FOUND', 'VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['publications'], summary: OPS.publicationsGet.summary, description: OPS.publicationsGet.description })
  @ApiParam(OPS.publicationsGet.params.round)
  @ApiQuery(OPS.publicationsGet.params.cursor)
  @ApiQuery(OPS.publicationsGet.params.limit)
  @ApiOkResponse({ description: OPS.publicationsGet.ok.description, schema: ref('PublicationDetail') })
  @Get('publications/:round')
  get(@CurrentActor() me: Actor, @Param('round') round: string, @Query() query: Record<string, unknown>) {
    return this.svc.get(me, round, query ?? {});
  }
}
