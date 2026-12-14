import { Body, Controller, Get, Headers, HttpCode, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiOkResponse, ApiOperation, ApiQuery } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor, ErrorCode } from '@neodb/domain';
import { CurrentActor } from '../auth/guards.js';
import { SessionOnly } from '../auth/perm-meta.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import type { OrgOrigin } from '../org/org-store.js';
import { IAM_ME_OPS as P } from './iam-me-contract.js';
import { MeService } from './me.service.js';

const origin = (req: FastifyRequest): OrgOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
/** x-errors는 조각 그대로(가드 코드는 routes.ts가 합친다) */
const errs = (op: { errors: readonly string[] }) => Errors(...(op.errors as readonly ErrorCode[]));
const etag = (reply: FastifyReply, s: { current: { rev: number } | null }) => {
  if (s.current) void reply.header('ETag', String(s.current.rev));
  return s;
};

/**
 * 마이페이지 › 프로필(T-P4-202) — 내 계정 · 권한표 읽기 · 결재 위임. 계약 조각 iam-me.openapi.json(operationId = iam{핸들러}).
 * 모두 세션 전용(@session — open-operations.json 허용 목록, D-147): 대상은 늘 세션 사용자 자신이다. 서비스가 실행자를 DB에서 다시 읽는다.
 * 클래스 이름이 operationId 모듈(iam — operation-id.ts)이라 설정 › 사용자(iam.controller.ts)와 같은 이름 IamController를 쓴다(app.module은 IamMeController로 들여온다).
 */
@Controller('me')
export class IamController {
  constructor(private readonly me: MeService) {}

  @SessionOnly()
  @errs(P.iamGetMyAccount)
  @ApiOperation({ tags: ['iam'], summary: P.iamGetMyAccount.summary, description: P.iamGetMyAccount.description })
  @ApiOkResponse({ description: P.iamGetMyAccount.ok.description, schema: ref('MyAccount') })
  @Get('account')
  getMyAccount(@CurrentActor() me: Actor) {
    return this.me.account(me);
  }

  @SessionOnly()
  @errs(P.iamGetMyPermissions)
  @ApiOperation({ tags: ['iam'], summary: P.iamGetMyPermissions.summary, description: P.iamGetMyPermissions.description })
  @ApiOkResponse({ description: P.iamGetMyPermissions.ok.description, schema: ref('MyPermTable') })
  @Get('permissions')
  getMyPermissions(@CurrentActor() me: Actor) {
    return this.me.permissions(me);
  }

  @SessionOnly()
  @errs(P.iamGetMyDelegation)
  @ApiOperation({ tags: ['iam'], summary: P.iamGetMyDelegation.summary, description: P.iamGetMyDelegation.description })
  @ApiOkResponse({ description: P.iamGetMyDelegation.ok.description, schema: ref('MyDelegationState') })
  @Get('delegation')
  async getMyDelegation(@CurrentActor() me: Actor, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, await this.me.delegation(me));
  }

  @SessionOnly()
  @errs(P.iamSetMyDelegation)
  @ApiOperation({ tags: ['iam'], summary: P.iamSetMyDelegation.summary, description: P.iamSetMyDelegation.description })
  @ApiBody({ required: true, schema: ref('DelegationBody') })
  @ApiOkResponse({ description: P.iamSetMyDelegation.ok.description, schema: ref('MyDelegationState') })
  @HttpCode(200)
  @Put('delegation')
  async setMyDelegation(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, await this.me.setDelegation(me, body, origin(req)));
  }

  @SessionOnly()
  @errs(P.iamEndMyDelegation)
  @ApiOperation({ tags: ['iam'], summary: P.iamEndMyDelegation.summary, description: P.iamEndMyDelegation.description })
  @ApiQuery(P.iamEndMyDelegation.params.delegationId as never)
  @ApiHeader(P.iamEndMyDelegation.params['If-Match'])
  @ApiOkResponse({ description: P.iamEndMyDelegation.ok.description, schema: ref('MyDelegationState') })
  @HttpCode(200)
  @Post('delegation/end')
  endMyDelegation(@CurrentActor() me: Actor, @Query('delegationId') id: unknown, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest) {
    return this.me.endDelegation(me, id, ifMatch, origin(req));
  }
}
