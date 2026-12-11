import { Body, Controller, Get, Headers, HttpCode, Param, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyScope } from '../common/idempotency.interceptor.js';
import type { WriteOrigin } from '../dict-batch/dict-batch.sql.js';
import { ref } from '../openapi/schemas.js';
import { DOMAIN_GROUPS_OPS as OPS } from './domain-groups-contract.js';
import { DomainGroupsService, type GroupDto } from './domain-groups.service.js';

const origin = (req: FastifyRequest): WriteOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
const tagged = async <T>(reply: FastifyReply, p: Promise<T>, rev: (x: T) => number): Promise<T> => {
  const r = await p;
  void reply.header('ETag', String(rev(r)));
  return r;
};
const op = (o: { summary: string; description: string }) => ApiOperation({ tags: ['domain-groups'], summary: o.summary, description: o.description });
const ok = (o: { ok: { status: number; description: string; schema: unknown; headers?: unknown } }) =>
  ApiResponse({ status: o.ok.status, description: o.ok.description, content: { 'application/json': { schema: o.ok.schema as never } }, ...(o.ok.headers ? { headers: o.ok.headers as never } : {}) });
const conflict = (o: { conflict: { $ref: string } }) => ApiResponse({ status: 409, description: '충돌', schema: o.conflict });

/** 도메인 그룹(T-P3-302) — 계약 조각 domain-groups.openapi.json 그대로(operationId = domainGroups{핸들러}) */
@Controller('domain-groups')
export class DomainGroupsController {
  constructor(private readonly svc: DomainGroupsService) {}

  @Can('dict.view')
  @Errors()
  @op(OPS.domainGroupsList)
  @ok(OPS.domainGroupsList)
  @Get()
  list(@CurrentActor() me: Actor) {
    return this.svc.list(me);
  }

  @Can('dict.group')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'SERVER_AUDIT_FAILED', 'CONFLICT_DUPLICATE')
  @op(OPS.domainGroupsCreate)
  @ApiHeader(OPS.domainGroupsCreate.params['Idempotency-Key'])
  @IdempotencyScope(({ moduleRef, actor }) => moduleRef.get(DomainGroupsService, { strict: false }).assertEditor(actor))
  @ApiBody({ required: true, schema: ref('DomainGroupRequest') })
  @conflict(OPS.domainGroupsCreate)
  @ok(OPS.domainGroupsCreate)
  @Post()
  create(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply): Promise<GroupDto> {
    return tagged(reply, this.svc.create(me, body, origin(req)), (g) => g.rev);
  }

  @Can('dict.view')
  @Errors('NOT_FOUND')
  @op(OPS.domainGroupsGet)
  @ApiParam(OPS.domainGroupsGet.params.id)
  @ok(OPS.domainGroupsGet)
  @Get(':id')
  get(@CurrentActor() me: Actor, @Param('id') id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    return tagged(reply, this.svc.get(me, id), (d) => d.group.rev);
  }

  @Can('dict.group')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'SERVER_AUDIT_FAILED', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'NOT_FOUND', 'CONFLICT_DUPLICATE')
  @op(OPS.domainGroupsUpdate)
  @ApiParam(OPS.domainGroupsUpdate.params.id)
  @ApiHeader(OPS.domainGroupsUpdate.params['If-Match'])
  @ApiBody({ required: true, schema: ref('DomainGroupRequest') })
  @conflict(OPS.domainGroupsUpdate)
  @ok(OPS.domainGroupsUpdate)
  @Patch(':id')
  update(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') m: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply): Promise<GroupDto> {
    return tagged(reply, this.svc.update(me, id, m, body, origin(req)), (g) => g.rev);
  }

  @Can('dict.group')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'SERVER_AUDIT_FAILED', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'NOT_FOUND')
  @op(OPS.domainGroupsSetStatus)
  @ApiParam(OPS.domainGroupsSetStatus.params.id)
  @ApiHeader(OPS.domainGroupsSetStatus.params['If-Match'])
  @ApiBody({ required: true, schema: ref('DomainGroupStatusRequest') })
  @conflict(OPS.domainGroupsSetStatus)
  @ok(OPS.domainGroupsSetStatus)
  @HttpCode(200)
  @Post(':id/status')
  setStatus(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') m: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply): Promise<GroupDto> {
    return tagged(reply, this.svc.setStatus(me, id, m, body, origin(req)), (g) => g.rev);
  }
}

/** 도메인 분류(T-P3-302) — 보기만. 추가 · 변경 · 사용 중지는 사전 신청(approvalsCreate) */
@Controller('domain-classes')
export class DomainClassesController {
  constructor(private readonly svc: DomainGroupsService) {}

  @Can('dict.view')
  @Errors('NOT_FOUND')
  @op(OPS.domainClassesGet)
  @ApiParam(OPS.domainClassesGet.params.id)
  @ok(OPS.domainClassesGet)
  @Get(':id')
  get(@CurrentActor() me: Actor, @Param('id') id: string) {
    return this.svc.getClass(me, id);
  }
}
