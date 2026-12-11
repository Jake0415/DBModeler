import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyReplay, IdempotencyScope } from '../common/idempotency.interceptor.js';
import { ref } from '../openapi/schemas.js';
import { CANDIDATES_OPS as OPS } from './candidates-contract.js';
import { CandidatesService } from './candidates.service.js';
import type { CandidateDecidedDto, CandidatePageDto, CandRegisteredDto } from './candidates.service.js';
import type { CandidateDetailDto, WriteOrigin } from './candidates.sql.js';

const origin = (req: FastifyRequest): WriteOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
const withEtag = async <T>(reply: FastifyReply, p: Promise<T>, rev: (x: T) => number): Promise<T> => {
  const r = await p;
  void reply.header('ETag', String(rev(r)));
  return r;
};
const op = (o: { summary: string; description: string }) => ApiOperation({ tags: ['candidates'], summary: o.summary, description: o.description });
/** 성공 응답(계약 조각 그대로 — 머리 포함) */
const ok = (o: { ok: { description: string; schema: unknown; headers?: unknown } }) =>
  ApiResponse({ status: 200, description: o.ok.description, content: { 'application/json': { schema: o.ok.schema as never } }, ...(o.ok.headers ? { headers: o.ok.headers as never } : {}) });
const conflict = (o: { conflict: { $ref: string } }) => ApiResponse({ status: 409, description: '충돌', schema: o.conflict });
const DECIDE = ['FORBIDDEN_STALE_PERMISSION', 'SERVER_AUDIT_FAILED', 'VALIDATION_REQUIRED_INPUT', 'NOT_FOUND', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE'] as const;

/**
 * 후보 큐(T-P3-202a) — 계약 조각 packages/api-client/contract/fragments/candidates.openapi.json 그대로(operationId = candidates{핸들러}).
 * 권한: 조회 dict.view · 등록 dict.request(+ 발생 위치 영역마다 model.edit) · 처리 cand.decide. 가드(@Can) + 서비스 재검사(지금 DB 계정).
 */
@Controller()
export class CandidatesController {
  constructor(private readonly svc: CandidatesService) {}

  @Can('dict.view')
  @Errors('FORBIDDEN_SCOPE', 'VALIDATION_FORMAT')
  @op(OPS.candidatesList)
  @ApiQuery(OPS.candidatesList.params.state as never)
  @ApiQuery(OPS.candidatesList.params.area)
  @ApiQuery(OPS.candidatesList.params.cursor)
  @ApiQuery(OPS.candidatesList.params.limit)
  @ok(OPS.candidatesList)
  @Get('candidates')
  list(@CurrentActor() me: Actor, @Query() q: Record<string, unknown>): Promise<CandidatePageDto> {
    return this.svc.list(me, q ?? {});
  }

  @Can('dict.request')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'SERVER_AUDIT_FAILED', 'FORBIDDEN_SCOPE', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'CONFLICT_DUPLICATE')
  @op(OPS.candidatesRegister)
  @ApiHeader(OPS.candidatesRegister.params['Idempotency-Key'])
  @IdempotencyScope(({ moduleRef, req, actor }) => moduleRef.get(CandidatesService, { strict: false }).assertRegisterScope(actor, req.body))
  // 재생 본문의 신청 번호는 지금 열람 권한으로 다시 가린다(TP3202a-01)
  @IdempotencyReplay(({ moduleRef, actor, body }) => moduleRef.get(CandidatesService, { strict: false }).replayRegistered(actor, body))
  @ApiBody({ required: true, schema: ref('CandRegisterRequest') })
  @conflict(OPS.candidatesRegister)
  @ok(OPS.candidatesRegister)
  @HttpCode(200)
  @Post('candidates')
  register(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest): Promise<CandRegisteredDto> {
    return this.svc.register(me, body, origin(req));
  }

  @Can('dict.view')
  @Errors('NOT_FOUND', 'VALIDATION_FORMAT')
  @op(OPS.candidatesGet)
  @ApiParam(OPS.candidatesGet.params.id)
  @ok(OPS.candidatesGet)
  @Get('candidates/:id')
  get(@CurrentActor() me: Actor, @Param('id') id: string, @Res({ passthrough: true }) reply: FastifyReply): Promise<CandidateDetailDto> {
    return withEtag(reply, this.svc.get(me, id), (r) => r.rev);
  }

  @Can('cand.decide')
  @Errors(...DECIDE, 'VALIDATION_FORMAT')
  @op(OPS.candidatesLink)
  @ApiParam(OPS.candidatesLink.params.id)
  @ApiHeader(OPS.candidatesLink.params['If-Match'])
  @ApiBody({ required: true, schema: ref('CandLinkRequest') })
  @conflict(OPS.candidatesLink)
  @ok(OPS.candidatesLink)
  @HttpCode(200)
  @Post('candidates/:id/link')
  link(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') m: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.decided(reply, this.svc.link(me, id, m, body, origin(req)));
  }

  @Can('cand.decide')
  @Errors(...DECIDE, 'VALIDATION_FORMAT')
  @op(OPS.candidatesReject)
  @ApiParam(OPS.candidatesReject.params.id)
  @ApiHeader(OPS.candidatesReject.params['If-Match'])
  @ApiBody({ required: true, schema: ref('CandRejectRequest') })
  @conflict(OPS.candidatesReject)
  @ok(OPS.candidatesReject)
  @HttpCode(200)
  @Post('candidates/:id/reject')
  reject(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') m: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.decided(reply, this.svc.reject(me, id, m, body, origin(req)));
  }

  @Can('cand.decide')
  @Errors(...DECIDE, 'VALIDATION_FORMAT')
  @op(OPS.candidatesGuide)
  @ApiParam(OPS.candidatesGuide.params.id)
  @ApiHeader(OPS.candidatesGuide.params['If-Match'])
  @ApiBody({ required: true, schema: ref('CandGuideRequest') })
  @conflict(OPS.candidatesGuide)
  @ok(OPS.candidatesGuide)
  @HttpCode(200)
  @Post('candidates/:id/guide')
  guide(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') m: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.decided(reply, this.svc.guide(me, id, m, body, origin(req)));
  }

  @Can('cand.decide')
  @Errors(...DECIDE)
  @op(OPS.candidatesReopen)
  @ApiParam(OPS.candidatesReopen.params.id)
  @ApiHeader(OPS.candidatesReopen.params['If-Match'])
  @conflict(OPS.candidatesReopen)
  @ok(OPS.candidatesReopen)
  @HttpCode(200)
  @Post('candidates/:id/reopen')
  reopen(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') m: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.decided(reply, this.svc.reopen(me, id, m, origin(req)));
  }

  private decided(reply: FastifyReply, p: Promise<CandidateDecidedDto>): Promise<CandidateDecidedDto> {
    return withEtag(reply, p, (r) => r.candidate.rev);
  }
}
