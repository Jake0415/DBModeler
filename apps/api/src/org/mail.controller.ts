import { Body, Controller, Get, Headers, HttpCode, Post, Put, Req, Res } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBody, ApiHeader, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor, ErrorCode } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { IdempotencyMissing } from '../common/idempotency.interceptor.js';
import { ref } from '../openapi/schemas.js';
import { MAIL_OPS as P } from './mail-contract.js';
import { MailService } from './mail.service.js';
import type { OrgOrigin } from './org-store.js';

const origin = (req: FastifyRequest): OrgOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
const etag = async <T extends { rev: number }>(reply: FastifyReply, p: Promise<T>): Promise<T> => {
  const r = await p;
  void reply.header('ETag', String(r.rev));
  return r;
};
const errs = (op: { errors: readonly string[] }) => Errors(...(op.errors as readonly ErrorCode[]));

/**
 * 메일 설정(T-P4-303 · D-143 ③) — 계약 조각 auth-sso.openapi.json의 /org/mail · /org/mail/test 그대로. 권한 settings: 가드(x-perm) + 서비스 재검사.
 * 클래스 이름이 operationId 앞말(org)을 정한다(openapi/operation-id.ts) — 기관 컨트롤러와 같은 이름이라 앱 모듈은 OrgMailController로 불러온다.
 */
@Controller()
export class OrgController {
  constructor(private readonly mail: MailService) {}

  @Can('settings')
  @errs(P.orgGetMail)
  @ApiOperation({ tags: ['org'], summary: P.orgGetMail.summary, description: P.orgGetMail.description })
  @ApiOkResponse({ description: P.orgGetMail.ok.description, schema: ref('OrgMail'), headers: P.orgGetMail.ok.headers as never })
  @Get('org/mail')
  getMail(@CurrentActor() me: Actor, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.mail.get(me));
  }

  @Can('settings')
  @errs(P.orgUpdateMail)
  @ApiOperation({ tags: ['org'], summary: P.orgUpdateMail.summary, description: P.orgUpdateMail.description })
  @ApiHeader(P.orgUpdateMail.params['If-Match'])
  @ApiBody({ required: true, schema: ref('OrgMailBody') })
  @ApiOkResponse({ description: P.orgUpdateMail.ok.description, schema: ref('OrgMail'), headers: P.orgUpdateMail.ok.headers as never })
  @Put('org/mail')
  updateMail(@CurrentActor() me: Actor, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.mail.update(me, ifMatch, body, origin(req)));
  }

  @Can('settings')
  @errs(P.orgTestMail)
  @ApiOperation({ tags: ['org'], summary: P.orgTestMail.summary, description: P.orgTestMail.description })
  @ApiHeader(P.orgTestMail.params['Idempotency-Key'])
  @IdempotencyMissing('VALIDATION_REQUIRED_INPUT') // 계약: 키 없음 = 400 VALIDATION_REQUIRED_INPUT(TP4303-06)
  @ApiAcceptedResponse({ description: P.orgTestMail.ok.description, schema: ref('MailTestResult') })
  @HttpCode(202)
  @Post('org/mail/test')
  testMail(@CurrentActor() me: Actor, @Headers('idempotency-key') key: string | undefined, @Req() req: FastifyRequest) {
    return this.mail.test(me, key, origin(req));
  }
}
