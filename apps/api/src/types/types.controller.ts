import { Body, Controller, Get, Headers, HttpCode, Param, Post, Put, Query, Req, Res, applyDecorators } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyReplay, IdempotencyScope } from '../common/idempotency.interceptor.js';
import type { TypeRequestDto } from './type-requests.sql.js';
import { TypeRequestsService } from './type-requests.service.js';
import { TYPES_OPS as OPS } from './types-contract.js';
import { TypesService, type TypeDetailDto, type TypeImpactDto, type TypeMovedDto, type TypeSavedDto } from './types.service.js';
import type { WriteOrigin } from './types.sql.js';

const origin = (req: FastifyRequest): WriteOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
/** 응답 rev를 ETag로도(api-client가 다음 변경 요청의 If-Match로 쓴다) */
const withEtag = async <T>(reply: FastifyReply, p: Promise<T>, rev: (x: T) => number): Promise<T> => {
  const r = await p;
  void reply.header('ETag', String(rev(r)));
  return r;
};

interface Param0 { name: string; in: 'path' | 'query' | 'header' }
interface Op { summary: string; description: string; params: Readonly<Record<string, Param0>>; body?: object; ok: { status: number; description: string; schema: object; headers?: object }; conflict?: object }
/** 계약 조각 한 operation의 문서 표시 — 요약 · 매개변수 · 본문 · 성공 응답(머리 포함) · 409를 조각 그대로 */
const op = (o: Op) => applyDecorators(
  ApiOperation({ tags: ['types'], summary: o.summary, description: o.description }),
  ...Object.values(o.params).map((p) => (p.in === 'path' ? ApiParam : p.in === 'query' ? ApiQuery : ApiHeader)(p as never)),
  ...(o.body ? [ApiBody({ required: true, schema: o.body as never })] : []),
  ...(o.conflict ? [ApiResponse({ status: 409, description: '충돌', schema: o.conflict as never })] : []),
  ApiResponse({ status: o.ok.status, description: o.ok.description, content: { 'application/json': { schema: o.ok.schema as never } }, ...(o.ok.headers ? { headers: o.ok.headers as never } : {}) }),
  HttpCode(o.ok.status),
);
/** 고치는 operation의 오류(가드 · 필터에서 나는 것 제외) */
const SAVE = ['FORBIDDEN_SCOPE', 'FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'SERVER_AUDIT_FAILED'] as const;
const EDIT = [...SAVE, 'NOT_FOUND', 'CONFLICT_STALE_REVISION', 'CONFLICT_DUPLICATE', 'CONFLICT_STATE'] as const;

/**
 * 데이터 타입(T-P3-402) — 계약 조각 packages/api-client/contract/fragments/datatypes.openapi.json 그대로(operationId = types{핸들러} — 시스템별 매핑은 catalog의 같은 이름 컨트롤러).
 * 권한: 조회 dict.view · 쓰기 type.std 또는 type.add. 가드(@Can) 뒤 서비스가 저장된 타입의 종류 · 적용 범위로 다시 본다(R-27).
 */
@Controller()
export class TypesController {
  constructor(private readonly svc: TypesService) {}

  @Can('dict.view')
  @op(OPS.typesList)
  @Get('types')
  list(@CurrentActor() me: Actor) {
    return this.svc.list(me);
  }

  @Can('type.std', 'type.add')
  @Errors(...EDIT)
  @op(OPS.typesCreate)
  @IdempotencyScope(({ moduleRef, req, actor }) => moduleRef.get(TypesService, { strict: false }).assertCreateScope(actor, req.body))
  @IdempotencyReplay(({ moduleRef, actor, body }) => moduleRef.get(TypesService, { strict: false }).replayCreated(actor, body))
  @Post('types')
  create(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply): Promise<TypeSavedDto> {
    return withEtag(reply, this.svc.create(me, body, origin(req)), (r) => r.type.rev);
  }

  @Can('dict.view')
  @Errors('NOT_FOUND')
  @op(OPS.typesGet)
  @Get('types/:ab')
  get(@CurrentActor() me: Actor, @Param('ab') ab: string, @Res({ passthrough: true }) reply: FastifyReply): Promise<TypeDetailDto> {
    return withEtag(reply, this.svc.get(me, ab), (r) => r.type.rev);
  }

  @Can('type.std', 'type.add')
  @Errors(...EDIT)
  @op(OPS.typesUpdate)
  @Put('types/:ab')
  update(
    @CurrentActor() me: Actor, @Param('ab') ab: string, @Headers('if-match') m: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<TypeSavedDto> {
    return withEtag(reply, this.svc.update(me, ab, m, body, origin(req)), (r) => r.type.rev);
  }

  @Can('type.std', 'type.add')
  @Errors(...EDIT)
  @op(OPS.typesMove)
  @Post('types/:ab/move')
  move(
    @CurrentActor() me: Actor, @Param('ab') ab: string, @Headers('if-match') m: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<TypeMovedDto> {
    return withEtag(reply, this.svc.move(me, ab, m, body, origin(req), false), (r) => r.type.rev);
  }

  @Can('type.std')
  @Errors(...EDIT)
  @op(OPS.typesPromote)
  @Post('types/:ab/promote')
  promote(
    @CurrentActor() me: Actor, @Param('ab') ab: string, @Headers('if-match') m: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<TypeMovedDto> {
    return withEtag(reply, this.svc.move(me, ab, m, body, origin(req), true), (r) => r.type.rev);
  }

  @Can('type.std', 'type.add')
  @Errors(...EDIT)
  @op(OPS.typesSetStatus)
  @Post('types/:ab/status')
  setStatus(
    @CurrentActor() me: Actor, @Param('ab') ab: string, @Headers('if-match') m: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<TypeSavedDto> {
    return withEtag(reply, this.svc.setStatus(me, ab, m, body, origin(req)), (r) => r.type.rev);
  }

  @Can('type.std', 'type.add')
  @Errors('FORBIDDEN_SCOPE', 'VALIDATION_FORMAT', 'NOT_FOUND')
  @op(OPS.typesPreviewImpact)
  @Post('type-impacts')
  previewImpact(@CurrentActor() me: Actor, @Body() body: unknown): Promise<TypeImpactDto> {
    return this.svc.previewImpact(me, body);
  }

  @Can('dict.view')
  @Errors('VALIDATION_FORMAT')
  @op(OPS.typesListLog)
  @Get('type-log')
  listLog(@CurrentActor() me: Actor, @Query() q: Record<string, unknown>) {
    return this.svc.listLog(me, q ?? {});
  }
}

/** 타입 추가 요청 — 목록 type.request | type.add · 보내기 · 회수 type.request · 거절 type.add(+ 그 시스템 담당) */
@Controller('type-requests')
export class TypeRequestsController {
  constructor(private readonly svc: TypeRequestsService) {}

  @Can('type.request', 'type.add')
  @op(OPS.typeRequestsList)
  @Get()
  list(@CurrentActor() me: Actor) {
    return this.svc.list(me);
  }

  @Can('type.request')
  @Errors(...SAVE, 'CONFLICT_DUPLICATE')
  @op(OPS.typeRequestsCreate)
  @IdempotencyScope(({ moduleRef, req, actor }) => moduleRef.get(TypeRequestsService, { strict: false }).assertCreateScope(actor, req.body))
  @Post()
  create(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply): Promise<TypeRequestDto> {
    return withEtag(reply, this.svc.create(me, body, origin(req)), (r) => r.rev);
  }

  @Can('type.add')
  @Errors(...SAVE, 'NOT_FOUND', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE')
  @op(OPS.typeRequestsReject)
  @Post(':id/reject')
  reject(
    @CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') m: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<TypeRequestDto> {
    return withEtag(reply, this.svc.reject(me, id, m, body, origin(req)), (r) => r.rev);
  }

  @Can('type.request')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'SERVER_AUDIT_FAILED', 'NOT_FOUND', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE')
  @op(OPS.typeRequestsWithdraw)
  @Post(':id/withdraw')
  withdraw(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') m: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply): Promise<TypeRequestDto> {
    return withEtag(reply, this.svc.withdraw(me, id, m, origin(req)), (r) => r.rev);
  }
}
