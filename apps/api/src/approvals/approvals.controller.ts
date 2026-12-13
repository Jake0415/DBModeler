import { Body, Controller, Get, Headers, HttpCode, Param, Post, Put, Query, Req, Res, SetMetadata } from '@nestjs/common';
import { ApiBody, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { CAN, Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { APPROVALS_OPS as OPS } from './approvals-contract.js';
import { IdempotencyScope } from '../common/idempotency.interceptor.js';
import { ApprovalsService, type WriteOrigin } from './approvals.service.js';
import { MODEL_VERSIONS_OPS as MV_OPS } from '../model-versions/model-versions-contract.js';
import { ModelVersionsService } from '../model-versions/model-versions.service.js';
import { NOTIFY_OPS } from '../notify/notify-contract.js';

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev(잠근 뒤 실행자 재확인) */
const origin = (req: FastifyRequest): WriteOrigin => ({ ip: req.ip ?? null, rev: req.session?.rev ?? null });
/** 응답 rev(정책은 ver)를 ETag로도 — api-client가 다음 변경 요청의 If-Match로 쓴다 */
const withEtag = async <T extends { rev: number } | { ver: number }>(reply: FastifyReply, p: Promise<T>): Promise<T> => {
  const r = await p;
  void reply.header('ETag', String('rev' in r ? r.rev : r.ver));
  return r;
};

/**
 * 결재(T-P2-202) — 사전 신청 · 결재함 목록 · 상세 · 승인 · 반려 · 항목별 반려 · 회수 · 결재 정책.
 * 계약 조각 packages/api-client/contract/fragments/approvals.openapi.json 그대로(operationId = approvals{핸들러}).
 * 권한: 가드(@Can — 배열은 05 §1-1 OR 판정) + 서비스 실행 직전 재검사(업무 잠금 → 실행자 행 재검사 → apprTransition).
 * 볼 수 없는 문서는 403이 아니라 404 NOT_FOUND(@neodb/domain APPR_HIDDEN_ERROR · 설계 §13.2).
 */
@Controller()
export class ApprovalsController {
  constructor(private readonly svc: ApprovalsService, private readonly versions: ModelVersionsService) {}

  @Can('dict.request')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_REQUIRED_SELECT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_DUPLICATE', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['approvals'], summary: OPS.approvalsCreate.summary, description: OPS.approvalsCreate.description })
  @ApiHeader(OPS.approvalsCreate.params['Idempotency-Key'])
  // Idempotency-Key 형식 · 재생 · 다른 본문 409는 공용 인터셉터(T-P2-011). 차지 · 재생 전에 신청 권한을 지금 DB로 다시 본다(F-351)
  @IdempotencyScope(({ moduleRef, req, actor }) => moduleRef.get(ApprovalsService, { strict: false }).assertCreateScope(actor, req.body))
  @ApiBody({ schema: ref('ApprovalCreate') })
  @ApiCreatedResponse({ description: '신청함 — 결재선 스냅샷 · 예약 · 신청 이력', schema: ref('ApprovalDetail') })
  @Post('approvals')
  create(
    @CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return withEtag(reply, this.svc.create(me, body, origin(req)));
  }

  @Can('dict.view', 'model.view')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['approvals'], summary: OPS.approvalsList.summary, description: OPS.approvalsList.description })
  @ApiQuery(OPS.approvalsList.params.box)
  @ApiQuery(OPS.approvalsList.params.type)
  @ApiQuery(OPS.approvalsList.params.step)
  @ApiQuery(OPS.approvalsList.params.cursor)
  @ApiQuery(OPS.approvalsList.params.limit)
  @ApiOkResponse({ description: '결재 문서 한 페이지 — 볼 수 없는 문서는 빠진다(건수에도 안 셈)', schema: ref('ApprovalPage') })
  @Get('approvals')
  list(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>) {
    return this.svc.list(me, query ?? {});
  }

  @Can('dict.view', 'model.view')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['approvals'], summary: OPS.approvalsGet.summary, description: OPS.approvalsGet.description })
  @ApiParam(OPS.approvalsGet.params.id)
  @ApiOkResponse({ description: '결재 문서', schema: ref('ApprovalDetail') })
  @Get('approvals/:id')
  get(@CurrentActor() me: Actor, @Param('id') id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.get(me, id));
  }

  // 결재함 [제출 사본 항목](T-P2-602 — 계약 조각 model-versions.openapi.json approvalsListSnapshotItems). 판정 · 읽기는 model-versions 서비스(사본 주인 = modeling)
  @Can('model.view')
  @Errors('FORBIDDEN_SCOPE', 'NOT_FOUND', 'VALIDATION_MALFORMED', 'VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['model-versions'], summary: MV_OPS.approvalsListSnapshotItems.summary, description: MV_OPS.approvalsListSnapshotItems.description })
  @ApiParam(MV_OPS.approvalsListSnapshotItems.params.docId)
  @ApiQuery(MV_OPS.approvalsListSnapshotItems.params.q)
  @ApiQuery(MV_OPS.approvalsListSnapshotItems.params.changed)
  @ApiQuery(MV_OPS.approvalsListSnapshotItems.params.cursor)
  @ApiQuery(MV_OPS.approvalsListSnapshotItems.params.limit)
  @ApiOkResponse({ description: MV_OPS.approvalsListSnapshotItems.ok.description, schema: ref('SnapshotItemPage') })
  @Get('approvals/:docId/snapshot/items')
  listSnapshotItems(@CurrentActor() me: Actor, @Param('docId') docId: string, @Query() q: Record<string, unknown>) {
    return this.versions.listSnapshotItems(me, docId, q ?? {});
  }

  @Can('appr.da', 'appr.biz', 'appr.final')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['approvals'], summary: OPS.approvalsApprove.summary, description: OPS.approvalsApprove.description })
  @ApiParam(OPS.approvalsApprove.params.id)
  @ApiHeader(OPS.approvalsApprove.params['If-Match'])
  @ApiBody({ schema: ref('ApprovalActBody') })
  @ApiOkResponse({ description: '승인함(마지막 단계면 반영까지)', schema: ref('ApprovalDetail') })
  @HttpCode(200)
  @Post('approvals/:id/approve')
  approve(
    @CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown,
    @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return withEtag(reply, this.svc.act(me, id, 'approve', ifMatch, body, origin(req)));
  }

  @Can('appr.da', 'appr.biz', 'appr.final')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['approvals'], summary: OPS.approvalsReject.summary, description: OPS.approvalsReject.description })
  @ApiParam(OPS.approvalsReject.params.id)
  @ApiHeader(OPS.approvalsReject.params['If-Match'])
  @ApiBody({ schema: ref('ApprovalRejectBody') })
  @ApiOkResponse({ description: '반려함', schema: ref('ApprovalDetail') })
  @HttpCode(200)
  @Post('approvals/:id/reject')
  reject(
    @CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown,
    @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return withEtag(reply, this.svc.act(me, id, 'reject', ifMatch, body, origin(req)));
  }

  @Can('appr.da', 'appr.final')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_REQUIRED_SELECT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['approvals'], summary: OPS.approvalsRejectItems.summary, description: OPS.approvalsRejectItems.description })
  @ApiParam(OPS.approvalsRejectItems.params.id)
  @ApiHeader(OPS.approvalsRejectItems.params['If-Match'])
  @ApiBody({ schema: ref('ApprovalRejectItemsBody') })
  @ApiOkResponse({ description: '항목별 반려함(남은 항목이 없으면 문서 반려)', schema: ref('ApprovalDetail') })
  @HttpCode(200)
  @Post('approvals/:id/reject-items')
  rejectItems(
    @CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown,
    @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return withEtag(reply, this.svc.act(me, id, 'reject_items', ifMatch, body, origin(req)));
  }

  // dict.common — 공통표준 신청(Admin 포함)을 낸 사람도 자기 신청을 회수한다(F-1215). 신청자 본인만은 전이표가 정한다
  @Can('dict.request', 'model.submit', 'dict.common')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['approvals'], summary: OPS.approvalsWithdraw.summary, description: OPS.approvalsWithdraw.description })
  @ApiParam(OPS.approvalsWithdraw.params.id)
  @ApiHeader(OPS.approvalsWithdraw.params['If-Match'])
  @ApiBody({ schema: ref('ApprovalWithdrawBody') })
  @ApiOkResponse({ description: '회수함', schema: ref('ApprovalDetail') })
  @HttpCode(200)
  @Post('approvals/:id/withdraw')
  withdraw(
    @CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown,
    @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return withEtag(reply, this.svc.act(me, id, 'withdraw', ifMatch, body, origin(req)));
  }

  // 의견 남기기(T-P2-G6F16 · D-072) — 권한은 결재함 열람 그대로(새 권한 id 없음). 문서 열람은 서비스가 같은 트랜잭션에서 다시 판정(볼 수 없으면 404).
  // 단계 · rev를 바꾸지 않아 If-Match · ETag · Idempotency-Key가 없다
  @Can('dict.view', 'model.view')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_MALFORMED', 'CONFLICT_STATE', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['approvals'], summary: OPS.approvalsComment.summary, description: OPS.approvalsComment.description })
  @ApiParam(OPS.approvalsComment.params.id)
  @ApiBody({ schema: ref('ApprovalCommentBody') })
  @ApiCreatedResponse({ description: '의견이 이력에 붙음 — 붙은 이력 행', schema: ref('ApprovalHistoryEntry') })
  @Post('approvals/:id/comments')
  comment(@CurrentActor() me: Actor, @Param('id') id: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.svc.comment(me, id, body, origin(req));
  }

  // 처리 [실행 취소](T-P3-005 · BH-approvals-131 · 132 · F-690 · D-097) — 결재 권한 묶음(승인 · 반려와 같은 가드). 그 결정을 한 사람 · 5분 · done 거부는 서비스(apprUndo)
  @Can('appr.da', 'appr.biz', 'appr.final')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_MALFORMED', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['approvals'], summary: OPS.approvalsUndo.summary, description: OPS.approvalsUndo.description })
  @ApiParam(OPS.approvalsUndo.params.id)
  @ApiHeader(OPS.approvalsUndo.params['If-Match'])
  @ApiOkResponse({ description: '되돌림 — 결정 전 단계의 문서', schema: ref('ApprovalDetail') })
  @HttpCode(200)
  @Post('approvals/:id/undo')
  undo(
    @CurrentActor() me: Actor, @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined,
    @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return withEtag(reply, this.svc.undo(me, id, ifMatch, origin(req)));
  }

  // 반려 표시 재검사(T-P3-005 · F-828) — 읽기 전용(본문이 있어 POST). 열람 권한 dict.view + 문서 열람 판정(볼 수 없으면 404)
  @SetMetadata(CAN, ['dict.view']) // 계약 x-perm이 배열 [dict.view](사전 문서 열람 묶음) — @Can 하나는 글자로 내보내므로 배열 그대로 둔다
  @Errors('FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_STATE', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['approvals'], summary: OPS.approvalsRecheck.summary, description: OPS.approvalsRecheck.description })
  @ApiParam(OPS.approvalsRecheck.params.id)
  @ApiBody({ schema: ref('ApprovalRecheckBody') })
  @ApiOkResponse({ description: '항목별 문제(신청 순서 · 검사한 항목만)', schema: ref('ApprovalRecheckDict') })
  @HttpCode(200)
  @Post('approvals/:id/recheck')
  recheck(@CurrentActor() me: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.recheck(me, id, body);
  }

  // 결재함 집계(T-P3-702 · MD-37) — 계약 조각 notify.openapi.json. 볼 수 있는 문서만 센다
  @Can('appr.da', 'appr.final', 'settings')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_FORMAT', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['approvals'], summary: NOTIFY_OPS.approvalsGetStats.summary, description: NOTIFY_OPS.approvalsGetStats.description })
  @ApiQuery(NOTIFY_OPS.approvalsGetStats.params.period as never)
  @ApiQuery(NOTIFY_OPS.approvalsGetStats.params.type as never)
  @ApiOkResponse({ description: NOTIFY_OPS.approvalsGetStats.ok.description, schema: ref('ApprovalStats') })
  @Get('approval-stats')
  getStats(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>) {
    return this.svc.getStats(me, query ?? {});
  }

  @Can('settings')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['approvals'], summary: OPS.approvalsGetPolicy.summary, description: OPS.approvalsGetPolicy.description })
  @ApiOkResponse({ description: '지금 결재 정책(저장 전이면 ver 0 기본값)', schema: ref('ApprovalPolicy') })
  @Get('approval-policy')
  getPolicy(@CurrentActor() me: Actor, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.getPolicy(me));
  }

  @Can('settings')
  @Errors('FORBIDDEN_STALE_PERMISSION', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['approvals'], summary: OPS.approvalsUpdatePolicy.summary, description: OPS.approvalsUpdatePolicy.description })
  @ApiHeader(OPS.approvalsUpdatePolicy.params['If-Match'])
  @ApiBody({ schema: ref('ApprovalPolicyUpdate') })
  @ApiOkResponse({ description: '새 판으로 저장함', schema: ref('ApprovalPolicy') })
  @Put('approval-policy')
  updatePolicy(
    @CurrentActor() me: Actor, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown,
    @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return withEtag(reply, this.svc.updatePolicy(me, ifMatch, body, origin(req)));
  }
}
