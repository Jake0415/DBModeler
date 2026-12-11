import { Body, Controller, Get, Headers, HttpCode, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyScope } from '../common/idempotency.interceptor.js';
import type { WriteOrigin } from '../dict-batch/dict-batch.sql.js';
import { ref } from '../openapi/schemas.js';
import { RULES_OPS as OPS } from './rules-contract.js';
import { RulesPolicyService, type PolicyImpactDto, type PolicyProposalDto, type RulePolicyDto } from './rules-policy.service.js';

const origin = (req: FastifyRequest): WriteOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
const withEtag = async <T>(reply: FastifyReply, p: Promise<T>, tag: (x: T) => number): Promise<T> => {
  const r = await p;
  void reply.header('ETag', String(tag(r)));
  return r;
};
const op = (o: { summary: string; description: string }) => ApiOperation({ tags: ['rules'], summary: o.summary, description: o.description });
const ok = (o: { ok: { status: number; description: string; schema: unknown; headers?: unknown } }) =>
  ApiResponse({ status: o.ok.status, description: o.ok.description, content: { 'application/json': { schema: o.ok.schema as never } }, ...(o.ok.headers ? { headers: o.ok.headers as never } : {}) });
const conflict = (o: { conflict: { $ref: string } }) => ApiResponse({ status: 409, description: '충돌', schema: o.conflict });

/** 검수 기준(T-P3-302) — 계약 조각 rules.openapi.json 그대로(operationId = rulePolicy{핸들러}) */
@Controller()
export class RulePolicyController {
  constructor(private readonly svc: RulesPolicyService) {}

  @Can('dict.view')
  @Errors()
  @op(OPS.rulePolicyGet)
  @ok(OPS.rulePolicyGet)
  @Get('rule-policy')
  get(@CurrentActor() me: Actor, @Res({ passthrough: true }) reply: FastifyReply): Promise<RulePolicyDto> {
    return withEtag(reply, this.svc.get(me), (r) => r.ver);
  }

  @Can('rules.edit')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'SERVER_AUDIT_FAILED', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE')
  @op(OPS.rulePolicySave)
  @ApiHeader(OPS.rulePolicySave.params['If-Match'])
  @ApiBody({ required: true, schema: ref('PolicySaveRequest') })
  @conflict(OPS.rulePolicySave)
  @ok(OPS.rulePolicySave)
  @Put('rule-policy')
  save(@CurrentActor() me: Actor, @Headers('if-match') m: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.save(me, m, body, origin(req)), (r) => r.policy.ver);
  }

  @Can('dict.view')
  @Errors('VALIDATION_FORMAT')
  @op(OPS.rulePolicyListVersions)
  @ApiQuery(OPS.rulePolicyListVersions.params.cursor)
  @ApiQuery(OPS.rulePolicyListVersions.params.limit)
  @ok(OPS.rulePolicyListVersions)
  @Get('rule-policy/versions')
  listVersions(@CurrentActor() me: Actor, @Query() q: Record<string, unknown>) {
    return this.svc.listVersions(me, q ?? {});
  }

  @Can('dict.view')
  @Errors('VALIDATION_FORMAT', 'NOT_FOUND')
  @op(OPS.rulePolicyGetVersion)
  @ApiParam(OPS.rulePolicyGetVersion.params.ver)
  @ok(OPS.rulePolicyGetVersion)
  @Get('rule-policy/versions/:ver')
  getVersion(@CurrentActor() me: Actor, @Param('ver') ver: string): Promise<RulePolicyDto> {
    return this.svc.getVersion(me, ver);
  }

  @Can('rules.edit')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'CONFLICT_DUPLICATE')
  @op(OPS.rulePolicyStartImpact)
  @ApiHeader(OPS.rulePolicyStartImpact.params['Idempotency-Key'])
  @IdempotencyScope(({ moduleRef, actor }) => moduleRef.get(RulesPolicyService, { strict: false }).assertEditor(actor))
  @ApiBody({ required: true, schema: ref('PolicyImpactRequest') })
  @conflict(OPS.rulePolicyStartImpact)
  @ok(OPS.rulePolicyStartImpact)
  @HttpCode(202)
  @Post('rule-policy/impacts')
  startImpact(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest): Promise<PolicyImpactDto> {
    return this.svc.startImpact(me, body, origin(req));
  }

  @Can('rules.edit')
  @Errors('VALIDATION_FORMAT', 'NOT_FOUND')
  @op(OPS.rulePolicyGetImpact)
  @ApiParam(OPS.rulePolicyGetImpact.params.id)
  @ok(OPS.rulePolicyGetImpact)
  @Get('rule-policy/impacts/:id')
  getImpact(@CurrentActor() me: Actor, @Param('id') id: string): Promise<PolicyImpactDto> {
    return this.svc.getImpact(me, id);
  }

  @Can('dict.view')
  @Errors()
  @op(OPS.rulePolicyListProposals)
  @ok(OPS.rulePolicyListProposals)
  @Get('rule-policy/proposals')
  listProposals(@CurrentActor() me: Actor) {
    return this.svc.listProposals(me);
  }

  @Can('dict.view')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'SERVER_AUDIT_FAILED', 'CONFLICT_DUPLICATE')
  @op(OPS.rulePolicyPropose)
  @ApiHeader(OPS.rulePolicyPropose.params['Idempotency-Key'])
  @IdempotencyScope(({ moduleRef, actor }) => moduleRef.get(RulesPolicyService, { strict: false }).assertViewer(actor))
  @ApiBody({ required: true, schema: ref('PolicyProposalRequest') })
  @conflict(OPS.rulePolicyPropose)
  @ok(OPS.rulePolicyPropose)
  @Post('rule-policy/proposals')
  propose(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest): Promise<PolicyProposalDto> {
    return this.svc.propose(me, body, origin(req));
  }

  @Can('rules.edit')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'SERVER_AUDIT_FAILED', 'NOT_FOUND', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE')
  @op(OPS.rulePolicyDecideProposal)
  @ApiParam(OPS.rulePolicyDecideProposal.params.id)
  @ApiHeader(OPS.rulePolicyDecideProposal.params['If-Match'])
  @ApiBody({ required: true, schema: ref('PolicyDecideRequest') })
  @conflict(OPS.rulePolicyDecideProposal)
  @ok(OPS.rulePolicyDecideProposal)
  @HttpCode(200)
  @Post('rule-policy/proposals/:id/decide')
  decideProposal(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') m: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply): Promise<PolicyProposalDto> {
    return withEtag(reply, this.svc.decideProposal(me, id, m, body, origin(req)), (r) => r.rev);
  }
}
