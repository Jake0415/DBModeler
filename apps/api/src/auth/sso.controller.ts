import { Body, Controller, Get, Headers, HttpCode, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiHeader, ApiOkResponse, ApiOperation, ApiProduces, ApiQuery } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { SSO_RETURN_HEADERS, SSO_START_HEADERS, type Actor, type ErrorCode } from '@neodb/domain';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { AUTH_SSO_OPS as P } from './auth-sso-contract.js';
import { AuthPolicyService } from './auth-policy.service.js';
import { Can, CurrentActor, Public } from './guards.js';
import { CrossSiteForm } from './perm-meta.js';
import { SESSION_COOKIE } from './session.service.js';
import { SSO_FLOW_COOKIE, SsoService, ssoFlowCookieOpts, type FinishResult } from './sso.service.js';

/** x-errors는 조각 그대로(가드 코드는 겹쳐도 한 번만 — routes.ts가 합친다) */
const errs = (op: { errors: readonly string[] }) => Errors(...(op.errors as readonly ErrorCode[]));
const sessionCookieOpts = () => ({ path: '/', httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production' });
/** 요청 출처(NEODB_PUBLIC_URL이 없을 때 우리 주소) */
const originOf = (req: FastifyRequest) => `${req.protocol}://${req.host}`;
const html = { 'text/html': { schema: { type: 'string' } } };

/**
 * 인증 방식 · SSO(T-P4-302) — 계약 조각 packages/api-client/contract/fragments/auth-sso.openapi.json 그대로(메일 설정은 303 — D-143).
 * 클래스 이름이 AuthController인 까닭: operationId = {컨트롤러 이름}{핸들러}(openapi/operation-id.ts) — 계약 이름(authSsoStart 등)과 같게. 밖에는 AuthSsoController로 내보낸다.
 * 공개(@public) 넷은 로그인 전 흐름(contract/open-operations.json), 인증 방식 읽기 · 저장은 users(가드 + 서비스 재검사).
 */
@Controller('auth')
class AuthController {
  constructor(private readonly sso: SsoService, private readonly policy: AuthPolicyService) {}

  @Public()
  @errs(P.authGetOptions)
  @ApiOperation({ tags: ['auth'], summary: P.authGetOptions.summary, description: P.authGetOptions.description })
  @ApiOkResponse({ description: P.authGetOptions.ok.description, schema: ref('AuthOptions') })
  @Get('options')
  getOptions() {
    return this.policy.options();
  }

  @Public()
  @errs(P.authSsoStart)
  @ApiOperation({ tags: ['auth'], summary: P.authSsoStart.summary, description: P.authSsoStart.description })
  @ApiQuery(P.authSsoStart.params.returnTo as never)
  @ApiOkResponse({ description: P.authSsoStart.ok.description, schema: ref('SsoStart'), headers: P.authSsoStart.ok.headers as never })
  @Get('sso/start')
  async ssoStart(@Query('returnTo') returnTo: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const r = await this.sso.start({ returnTo, cookieOrigin: originOf(req), oldSession: req.cookies?.[SESSION_COOKIE] });
    void reply.headers(SSO_START_HEADERS);
    reply.setCookie(SSO_FLOW_COOKIE, r.flowCookie, ssoFlowCookieOpts);
    return r.body;
  }

  /** 돌아오기 응답 — 본문은 domain ssoReturnHtml로 만든 것만, 헤더는 SSO_RETURN_HEADERS 그대로. 흐름 쿠키는 성공 · 실패 모두 지운다 */
  private send(reply: FastifyReply, r: FinishResult) {
    reply.clearCookie(SSO_FLOW_COOKIE, { path: ssoFlowCookieOpts.path, secure: true, sameSite: 'none' });
    if (r.sessionToken) reply.setCookie(SESSION_COOKIE, r.sessionToken, sessionCookieOpts());
    void reply.status(200).headers(SSO_RETURN_HEADERS).send(r.html);
  }

  private ctx(req: FastifyRequest) {
    return { flowCookie: req.cookies?.[SSO_FLOW_COOKIE], oldSession: req.cookies?.[SESSION_COOKIE], ip: req.ip ?? null, ua: req.headers['user-agent'], origin: originOf(req) };
  }

  @Public()
  @CrossSiteForm()
  @errs(P.authSsoSamlAcs)
  @ApiOperation({ tags: ['auth'], summary: P.authSsoSamlAcs.summary, description: P.authSsoSamlAcs.description })
  @ApiConsumes('application/x-www-form-urlencoded')
  @ApiBody({ required: true, schema: ref('SamlAcsForm') })
  @ApiProduces('text/html')
  @ApiOkResponse({ description: P.authSsoSamlAcs.ok.description, content: html, headers: P.authSsoSamlAcs.ok.headers as never })
  @Post('sso/saml/acs')
  @HttpCode(200)
  async ssoSamlAcs(@Body() body: unknown, @Req() req: FastifyRequest, @Res() reply: FastifyReply) {
    this.send(reply, await this.sso.samlAcs(body, this.ctx(req)));
  }

  @Public()
  @errs(P.authSsoOidcCallback)
  @ApiOperation({ tags: ['auth'], summary: P.authSsoOidcCallback.summary, description: P.authSsoOidcCallback.description })
  @ApiQuery(P.authSsoOidcCallback.params.code as never)
  @ApiQuery(P.authSsoOidcCallback.params.state as never)
  @ApiQuery(P.authSsoOidcCallback.params.error as never)
  @ApiQuery(P.authSsoOidcCallback.params.error_description as never)
  @ApiProduces('text/html')
  @ApiOkResponse({ description: P.authSsoOidcCallback.ok.description, content: html, headers: P.authSsoOidcCallback.ok.headers as never })
  @Get('sso/oidc/callback')
  async ssoOidcCallback(@Query() q: Record<string, unknown>, @Req() req: FastifyRequest, @Res() reply: FastifyReply) {
    this.send(reply, await this.sso.oidcCallback(q ?? {}, this.ctx(req)));
  }

  @Can('users')
  @errs(P.authGetPolicy)
  @ApiOperation({ tags: ['auth'], summary: P.authGetPolicy.summary, description: P.authGetPolicy.description })
  @ApiOkResponse({ description: P.authGetPolicy.ok.description, schema: ref('AuthPolicy'), headers: P.authGetPolicy.ok.headers as never })
  @Get('policy')
  async getPolicy(@CurrentActor() me: Actor, @Res({ passthrough: true }) reply: FastifyReply) {
    const r = await this.policy.get(me);
    void reply.header('ETag', String(r.rev));
    return r;
  }

  @Can('users')
  @errs(P.authUpdatePolicy)
  @ApiOperation({ tags: ['auth'], summary: P.authUpdatePolicy.summary, description: P.authUpdatePolicy.description })
  @ApiHeader(P.authUpdatePolicy.params['If-Match'])
  @ApiBody({ required: true, schema: ref('AuthPolicyBody') })
  @ApiOkResponse({ description: P.authUpdatePolicy.ok.description, schema: ref('AuthPolicy'), headers: P.authUpdatePolicy.ok.headers as never })
  @Put('policy')
  async updatePolicy(@CurrentActor() me: Actor, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const r = await this.policy.update(me, ifMatch, body, { ip: req.ip ?? null, rev: req.session?.rev ?? null });
    void reply.header('ETag', String(r.rev));
    return r;
  }
}

export { AuthController as AuthSsoController };
