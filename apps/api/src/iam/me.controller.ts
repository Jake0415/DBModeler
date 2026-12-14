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
import { MeProfileService } from './me-profile.service.js';

const origin = (req: FastifyRequest): OrgOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
/** 프로필 rev → ETag */
const revTag = <T extends { rev: number }>(reply: FastifyReply, p: T): T => {
  void reply.header('ETag', String(p.rev));
  return p;
};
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
  constructor(
    private readonly me: MeService,
    private readonly prof: MeProfileService,
  ) {}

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

  // ---- 프로필 · 보안(T-P4-203b · F-1441) — 내 연락처 · 표시 이름 · 이메일 중복 검사 · 접속 중인 세션 · 세션 로그아웃 · 최근 로그인

  @SessionOnly()
  @errs(P.iamGetMyProfile)
  @ApiOperation({ tags: ['iam'], summary: P.iamGetMyProfile.summary, description: P.iamGetMyProfile.description })
  @ApiOkResponse({ description: P.iamGetMyProfile.ok.description, schema: ref('MyProfile') })
  @Get('profile')
  async getMyProfile(@CurrentActor() me: Actor, @Res({ passthrough: true }) reply: FastifyReply) {
    return revTag(reply, await this.prof.profile(me));
  }

  @SessionOnly()
  @errs(P.iamSetMyProfile)
  @ApiOperation({ tags: ['iam'], summary: P.iamSetMyProfile.summary, description: P.iamSetMyProfile.description })
  @ApiHeader(P.iamSetMyProfile.params['If-Match'])
  @ApiBody({ required: true, schema: ref('MyProfileBody') })
  @ApiOkResponse({ description: P.iamSetMyProfile.ok.description, schema: ref('MyProfile') })
  @HttpCode(200)
  @Put('profile')
  async setMyProfile(@CurrentActor() me: Actor, @Body() body: unknown, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return revTag(reply, await this.prof.setProfile(me, body, ifMatch, origin(req), req.session?.sessionId ?? null));
  }

  @SessionOnly()
  @errs(P.iamCheckMyMail)
  @ApiOperation({ tags: ['iam'], summary: P.iamCheckMyMail.summary, description: P.iamCheckMyMail.description })
  @ApiQuery(P.iamCheckMyMail.params.mail as never)
  @ApiOkResponse({ description: P.iamCheckMyMail.ok.description, schema: ref('MailCheck') })
  @Get('profile/mail-check')
  checkMyMail(@CurrentActor() me: Actor, @Query('mail') mail: unknown) {
    return this.prof.checkMail(me, mail);
  }

  @SessionOnly()
  @errs(P.iamGetMySessions)
  @ApiOperation({ tags: ['iam'], summary: P.iamGetMySessions.summary, description: P.iamGetMySessions.description })
  @ApiOkResponse({ description: P.iamGetMySessions.ok.description, schema: ref('MySessions') })
  @Get('sessions')
  getMySessions(@CurrentActor() me: Actor, @Req() req: FastifyRequest) {
    return this.prof.sessions(me, req.session?.sessionId ?? null);
  }

  @SessionOnly()
  @errs(P.iamEndMySession)
  @ApiOperation({ tags: ['iam'], summary: P.iamEndMySession.summary, description: P.iamEndMySession.description })
  @ApiQuery(P.iamEndMySession.params.sessionId as never)
  @ApiOkResponse({ description: P.iamEndMySession.ok.description, schema: ref('MySessions') })
  @HttpCode(200)
  @Post('sessions/end')
  endMySession(@CurrentActor() me: Actor, @Query('sessionId') id: unknown, @Req() req: FastifyRequest) {
    return this.prof.endSession(me, id, req.session?.sessionId ?? null, origin(req));
  }

  @SessionOnly()
  @errs(P.iamGetMyLogins)
  @ApiOperation({ tags: ['iam'], summary: P.iamGetMyLogins.summary, description: P.iamGetMyLogins.description })
  @ApiOkResponse({ description: P.iamGetMyLogins.ok.description, schema: ref('MyLogins') })
  @Get('logins')
  getMyLogins(@CurrentActor() me: Actor) {
    return this.prof.logins(me);
  }
}
