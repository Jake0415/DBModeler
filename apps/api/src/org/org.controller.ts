import { Body, Controller, Get, Headers, HttpCode, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCreatedResponse, ApiHeader, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { SessionOnly } from '../auth/perm-meta.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { AdminRequestsService } from './admin-requests.service.js';
import { ORG_OPS as OPS } from './org-contract.js';
import { OrgService } from './org.service.js';
import type { OrgOrigin } from './org-store.js';
import type { ErrorCode } from '@neodb/domain';
import { IAM_USERS_PARAMS } from '../iam/iam-users-contract.js';

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev(잠근 뒤 실행자 재확인) */
const origin = (req: FastifyRequest): OrgOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
const etag = async <T extends { rev: number }>(reply: FastifyReply, p: Promise<T>): Promise<T> => {
  const r = await p;
  void reply.header('ETag', String(r.rev));
  return r;
};
/** x-errors는 조각 그대로(가드 코드는 겹쳐도 한 번만 — routes.ts가 합친다) */
const errs = (op: { errors: readonly string[] }) => Errors(...(op.errors as readonly ErrorCode[]));
const P = OPS;
/** iam-users 조각(T-P5-001)의 관리 요청 목록 질의 매개변수 — 정의 그대로(x-adds-to 칸만 뺌) */
const { 'x-adds-to': _t, ...ADMIN_REQ_TARGET } = IAM_USERS_PARAMS.AdminRequestTarget;
const { 'x-adds-to': _k, ...ADMIN_REQ_KIND } = IAM_USERS_PARAMS.AdminRequestKind;

/**
 * org(T-P4-102) — 기관 정보 · 사업 · 사업 종료 · 관리 변경 확인 요청 · 역할 변경 영향 · 내 요청 · 이름 · 부서 수정.
 * 계약 조각 packages/api-client/contract/fragments/org.openapi.json 그대로(operationId = org{핸들러}). 권한: 가드(x-perm) + 서비스 재검사.
 */
@Controller()
export class OrgController {
  constructor(private readonly org: OrgService, private readonly ar: AdminRequestsService) {}

  // ---- 기관 정보

  @Can('dict.view')
  @errs(P.orgGetInfo)
  @ApiOperation({ tags: ['org'], summary: P.orgGetInfo.summary, description: P.orgGetInfo.description })
  @ApiOkResponse({ description: P.orgGetInfo.ok.description, schema: ref('OrgInfo'), headers: P.orgGetInfo.ok.headers as never })
  @Get('org/info')
  getInfo(@CurrentActor() me: Actor, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.org.getInfo(me));
  }

  @Can('settings')
  @errs(P.orgUpdateInfo)
  @ApiOperation({ tags: ['org'], summary: P.orgUpdateInfo.summary, description: P.orgUpdateInfo.description })
  @ApiHeader(P.orgUpdateInfo.params['If-Match'])
  @ApiBody({ required: true, schema: ref('OrgInfoBody') })
  @ApiOkResponse({ description: P.orgUpdateInfo.ok.description, schema: ref('OrgInfo'), headers: P.orgUpdateInfo.ok.headers as never })
  @Put('org/info')
  updateInfo(@CurrentActor() me: Actor, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.org.updateInfo(me, ifMatch, body, origin(req)));
  }

  // ---- 사업

  @Can('settings', 'users')
  @errs(P.orgListProjects)
  @ApiOperation({ tags: ['org'], summary: P.orgListProjects.summary, description: P.orgListProjects.description })
  @ApiQuery(P.orgListProjects.params.ended as never)
  @ApiQuery(P.orgListProjects.params.cursor as never)
  @ApiQuery(P.orgListProjects.params.limit as never)
  @ApiOkResponse({ description: P.orgListProjects.ok.description, schema: ref('ProjectPage') })
  @Get('projects')
  listProjects(@CurrentActor() me: Actor, @Query() q: Record<string, unknown>) {
    return this.org.listProjects(me, q ?? {});
  }

  @Can('settings')
  @errs(P.orgCreateProject)
  @ApiOperation({ tags: ['org'], summary: P.orgCreateProject.summary, description: P.orgCreateProject.description })
  @ApiHeader(P.orgCreateProject.params['Idempotency-Key'])
  @ApiBody({ required: true, schema: ref('ProjectCreate') })
  @ApiCreatedResponse({ description: P.orgCreateProject.ok.description, schema: ref('Project') })
  @Post('projects')
  createProject(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.org.createProject(me, body, origin(req)));
  }

  @Can('settings')
  @errs(P.orgUpdateProject)
  @ApiOperation({ tags: ['org'], summary: P.orgUpdateProject.summary, description: P.orgUpdateProject.description })
  @ApiParam(P.orgUpdateProject.params.id as never)
  @ApiHeader(P.orgUpdateProject.params['If-Match'])
  @ApiBody({ required: true, schema: ref('ProjectUpdate') })
  @ApiOkResponse({ description: P.orgUpdateProject.ok.description, schema: ref('ProjectUpdateResult') })
  @Patch('projects/:id')
  updateProject(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.org.updateProject(me, id, ifMatch, body, origin(req));
  }

  @Can('settings')
  @errs(P.orgGetProjectPeriodPlan)
  @ApiOperation({ tags: ['org'], summary: P.orgGetProjectPeriodPlan.summary, description: P.orgGetProjectPeriodPlan.description })
  @ApiParam(P.orgGetProjectPeriodPlan.params.id as never)
  @ApiOkResponse({ description: P.orgGetProjectPeriodPlan.ok.description, schema: ref('ProjectPeriodPlan') })
  @Get('projects/:id/period-plan')
  getProjectPeriodPlan(@CurrentActor() me: Actor, @Param('id') id: string) {
    return this.org.periodPlan(me, id);
  }

  @Can('users')
  @errs(P.orgGetProjectClosePlan)
  @ApiOperation({ tags: ['org'], summary: P.orgGetProjectClosePlan.summary, description: P.orgGetProjectClosePlan.description })
  @ApiParam(P.orgGetProjectClosePlan.params.id as never)
  @ApiOkResponse({ description: P.orgGetProjectClosePlan.ok.description, schema: ref('ProjectClosePlan') })
  @Get('projects/:id/close-plan')
  getProjectClosePlan(@CurrentActor() me: Actor, @Param('id') id: string) {
    return this.org.closePlan(me, id);
  }

  @Can('users')
  @errs(P.orgCloseProject)
  @ApiOperation({ tags: ['org'], summary: P.orgCloseProject.summary, description: P.orgCloseProject.description })
  @ApiParam(P.orgCloseProject.params.id as never)
  @ApiHeader(P.orgCloseProject.params['If-Match'])
  @ApiHeader(P.orgCloseProject.params['Idempotency-Key'])
  @ApiBody({ required: true, schema: ref('ProjectClose') })
  @ApiOkResponse({ description: P.orgCloseProject.ok.description, schema: ref('ProjectCloseResult') })
  @HttpCode(200)
  @Post('projects/:id/close')
  closeProject(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.org.close(me, id, ifMatch, body, origin(req));
  }

  // ---- 관리 변경 확인 요청

  @Can('admin.confirm', 'users', 'settings')
  @errs(P.orgListAdminRequests)
  @ApiOperation({ tags: ['org'], summary: P.orgListAdminRequests.summary, description: P.orgListAdminRequests.description })
  @ApiQuery(P.orgListAdminRequests.params.status as never)
  @ApiQuery(P.orgListAdminRequests.params.cursor as never)
  @ApiQuery(P.orgListAdminRequests.params.limit as never)
  // T-P5-002 — iam-users 조각 AdminRequestTarget · AdminRequestKind(x-adds-to 이 operation, BH-settings-121)
  @ApiQuery(ADMIN_REQ_TARGET as never)
  @ApiQuery(ADMIN_REQ_KIND as never)
  @ApiOkResponse({ description: P.orgListAdminRequests.ok.description, schema: ref('AdminRequestPage') })
  @Get('admin-requests')
  listAdminRequests(@CurrentActor() me: Actor, @Query() q: Record<string, unknown>) {
    return this.ar.list(me, q ?? {});
  }

  @Can('admin.confirm', 'users', 'settings')
  @errs(P.orgGetAdminRequest)
  @ApiOperation({ tags: ['org'], summary: P.orgGetAdminRequest.summary, description: P.orgGetAdminRequest.description })
  @ApiParam(P.orgGetAdminRequest.params.id as never)
  @ApiOkResponse({ description: P.orgGetAdminRequest.ok.description, schema: ref('AdminRequest'), headers: P.orgGetAdminRequest.ok.headers as never })
  @Get('admin-requests/:id')
  getAdminRequest(@CurrentActor() me: Actor, @Param('id') id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    return etag(reply, this.ar.get(me, id));
  }

  @Can('admin.confirm', 'users')
  @errs(P.orgConfirmAdminRequest)
  @ApiOperation({ tags: ['org'], summary: P.orgConfirmAdminRequest.summary, description: P.orgConfirmAdminRequest.description })
  @ApiParam(P.orgConfirmAdminRequest.params.id as never)
  @ApiHeader(P.orgConfirmAdminRequest.params['If-Match'])
  @ApiOkResponse({ description: P.orgConfirmAdminRequest.ok.description, schema: ref('AdminRequestDecision') })
  @HttpCode(200)
  @Post('admin-requests/:id/confirm')
  confirmAdminRequest(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest) {
    return this.ar.confirm(me, id, ifMatch, origin(req));
  }

  @Can('admin.confirm', 'users')
  @errs(P.orgRejectAdminRequest)
  @ApiOperation({ tags: ['org'], summary: P.orgRejectAdminRequest.summary, description: P.orgRejectAdminRequest.description })
  @ApiParam(P.orgRejectAdminRequest.params.id as never)
  @ApiHeader(P.orgRejectAdminRequest.params['If-Match'])
  // T-P5-002 — iam-users 조각 AdminRequestRejectByKind: 본문은 두 스키마의 anyOf, 서비스가 요청 행 kind로 다시 검사(role_change = why 선택)
  @ApiBody({ required: true, schema: { anyOf: [ref('AdminRequestRejectBody'), ref('RoleChangeRejectBody')] } })
  @ApiOkResponse({ description: P.orgRejectAdminRequest.ok.description, schema: ref('AdminRequestDecision') })
  @HttpCode(200)
  @Post('admin-requests/:id/reject')
  rejectAdminRequest(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.ar.reject(me, id, ifMatch, body, origin(req));
  }

  @Can('settings', 'users')
  @errs(P.orgWithdrawAdminRequest)
  @ApiOperation({ tags: ['org'], summary: P.orgWithdrawAdminRequest.summary, description: P.orgWithdrawAdminRequest.description })
  @ApiParam(P.orgWithdrawAdminRequest.params.id as never)
  @ApiHeader(P.orgWithdrawAdminRequest.params['If-Match'])
  @ApiOkResponse({ description: P.orgWithdrawAdminRequest.ok.description, schema: ref('AdminRequest') })
  @HttpCode(200)
  @Post('admin-requests/:id/withdraw')
  withdrawAdminRequest(@CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest) {
    return this.ar.withdraw(me, id, ifMatch, origin(req));
  }

  @Can('users')
  @errs(P.orgGetRoleImpact)
  @ApiOperation({ tags: ['org'], summary: P.orgGetRoleImpact.summary, description: P.orgGetRoleImpact.description })
  @ApiBody({ required: true, schema: ref('RoleImpactRequest') })
  @ApiOkResponse({ description: P.orgGetRoleImpact.ok.description, schema: ref('RoleImpact') })
  @HttpCode(200)
  @Post('role-impact')
  getRoleImpact(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.ar.impact(me, body, origin(req));
  }

  // ---- 내 요청(세션 전용 — 자기 자신 대상, 경로 · 쿼리에 남의 id 없음)

  @SessionOnly()
  @errs(P.orgListMyAdminRequests)
  @ApiOperation({ tags: ['org'], summary: P.orgListMyAdminRequests.summary, description: P.orgListMyAdminRequests.description })
  @ApiOkResponse({ description: P.orgListMyAdminRequests.ok.description, schema: ref('AdminRequestList') })
  @Get('me/admin-requests')
  listMyAdminRequests(@CurrentActor() me: Actor) {
    return this.ar.listMine(me);
  }

  @SessionOnly()
  @errs(P.orgGetMyProfileRequest)
  @ApiOperation({ tags: ['org'], summary: P.orgGetMyProfileRequest.summary, description: P.orgGetMyProfileRequest.description })
  @ApiOkResponse({ description: P.orgGetMyProfileRequest.ok.description, schema: ref('AdminRequest'), headers: P.orgGetMyProfileRequest.ok.headers as never })
  @ApiNoContentResponse({ description: '대기 중인 요청 없음' })
  @Get('me/profile-request')
  async getMyProfileRequest(@CurrentActor() me: Actor, @Res({ passthrough: true }) reply: FastifyReply) {
    const r = await this.ar.getMyProfile(me);
    if (!r) {
      void reply.status(204);
      return undefined;
    }
    void reply.header('ETag', String(r.rev));
    return r;
  }

  @SessionOnly()
  @errs(P.orgCreateMyProfileRequest)
  @ApiOperation({ tags: ['org'], summary: P.orgCreateMyProfileRequest.summary, description: P.orgCreateMyProfileRequest.description })
  @ApiHeader(P.orgCreateMyProfileRequest.params['Idempotency-Key'])
  @ApiBody({ required: true, schema: ref('ProfileRequestBody') })
  @ApiCreatedResponse({ description: P.orgCreateMyProfileRequest.ok.description, schema: ref('ProfileRequestResult') })
  @Post('me/profile-request')
  createMyProfileRequest(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.ar.createMyProfile(me, body, origin(req));
  }

  @SessionOnly()
  @errs(P.orgWithdrawMyProfileRequest)
  @ApiOperation({ tags: ['org'], summary: P.orgWithdrawMyProfileRequest.summary, description: P.orgWithdrawMyProfileRequest.description })
  @ApiQuery(P.orgWithdrawMyProfileRequest.params.requestId as never)
  @ApiHeader(P.orgWithdrawMyProfileRequest.params['If-Match'])
  @ApiOkResponse({ description: P.orgWithdrawMyProfileRequest.ok.description, schema: ref('AdminRequest') })
  @HttpCode(200)
  @Post('me/profile-request/withdraw')
  withdrawMyProfileRequest(@CurrentActor() me: Actor, @Query('requestId') requestId: unknown, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest) {
    return this.ar.withdrawMyProfile(me, requestId, ifMatch, origin(req));
  }
  // ---- 역할 · 시스템 변경 요청(세션 전용 — T-P4-202 · F-1260, 자기 자신 대상)

  @SessionOnly()
  @errs(P.orgGetMyRoleRequest)
  @ApiOperation({ tags: ['org'], summary: P.orgGetMyRoleRequest.summary, description: P.orgGetMyRoleRequest.description })
  @ApiOkResponse({ description: P.orgGetMyRoleRequest.ok.description, schema: ref('MyRoleRequest') })
  @Get('me/role-request')
  getMyRoleRequest(@CurrentActor() me: Actor) {
    return this.ar.getMyRole(me);
  }

  @SessionOnly()
  @errs(P.orgCreateMyRoleRequest)
  @ApiOperation({ tags: ['org'], summary: P.orgCreateMyRoleRequest.summary, description: P.orgCreateMyRoleRequest.description })
  @ApiHeader(P.orgCreateMyRoleRequest.params['Idempotency-Key'])
  @ApiBody({ required: true, schema: ref('RoleChangeRequestBody') })
  @ApiCreatedResponse({ description: P.orgCreateMyRoleRequest.ok.description, schema: ref('ProfileRequestResult') })
  @Post('me/role-request')
  createMyRoleRequest(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.ar.createMyRole(me, body, origin(req));
  }

  @SessionOnly()
  @errs(P.orgWithdrawMyRoleRequest)
  @ApiOperation({ tags: ['org'], summary: P.orgWithdrawMyRoleRequest.summary, description: P.orgWithdrawMyRoleRequest.description })
  @ApiQuery(P.orgWithdrawMyRoleRequest.params.requestId as never)
  @ApiHeader(P.orgWithdrawMyRoleRequest.params['If-Match'])
  @ApiOkResponse({ description: P.orgWithdrawMyRoleRequest.ok.description, schema: ref('AdminRequest') })
  @HttpCode(200)
  @Post('me/role-request/withdraw')
  withdrawMyRoleRequest(@CurrentActor() me: Actor, @Query('requestId') requestId: unknown, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest) {
    return this.ar.withdrawMyRole(me, requestId, ifMatch, origin(req));
  }
}
