import { Controller, Get, Headers, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { OPS_LIMITS, type Actor } from '@neodb/domain';
import { Can, CurrentActor, DenyDetail } from '../auth/guards.js';
import { RequestDeadline } from '../common/request-deadline.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { OPS_OPS as OPS, OPS_PARAMS as P } from './ops-contract.js';
import { OpsService } from './ops.service.js';

/**
 * 시스템 상태(SC-OPS · T-P6-201) — 계약 조각 packages/api-client/contract/fragments/ops.openapi.json 그대로(operationId = ops{핸들러}).
 * 권한: settings(Admin — PERMS 그대로) — 가드 + 서비스 재검사(rules canSeeOps · opsAckGate).
 */
@Controller('ops')
export class OpsController {
  constructor(private readonly svc: OpsService) {}

  @Can('settings')
  @Errors('VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_UNAVAILABLE')
  @ApiOperation({ tags: ['ops'], summary: OPS.opsGetStatus.summary, description: OPS.opsGetStatus.description })
  @ApiOkResponse({ description: '시스템 상태', headers: { 'Cache-Control': { description: 'no-store', schema: { type: 'string' } } }, schema: ref('OpsStatus') })
  // 요청 전체 마감 2초(§8.5) — 요청 수신부터 센다: 가드의 세션 조회 · 서비스 DB 읽기가 같은 마감을 쓴다(TP6201-RR1-03)
  @RequestDeadline(OPS_LIMITS.statusTimeoutMs)
  @Get('status')
  async getStatus(@CurrentActor() me: Actor, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    void reply.header('Cache-Control', 'no-store');
    return this.svc.status(me, new Date(), req.deadlineAt);
  }

  @Can('settings')
  @Errors('VALIDATION_MALFORMED', 'SERVER_INTERNAL')
  @ApiOperation({ tags: ['ops'], summary: OPS.opsListAlerts.summary, description: OPS.opsListAlerts.description })
  @ApiQuery(P.STATE)
  @ApiQuery(P.CURSOR)
  @ApiQuery(P.LIMIT)
  @ApiOkResponse({ description: '알림 한 쪽', schema: ref('OpsAlertPage') })
  @Get('alerts')
  listAlerts(@CurrentActor() me: Actor, @Query() q: Record<string, unknown>) {
    return this.svc.listAlerts(me, q);
  }

  @Can('settings')
  // 계약 opsAckAlert 403 detail.reason no_perm — 가드 거부도 서비스 재검사(opsAckGate)와 같은 detail(TP6201-08)
  @DenyDetail({ reason: 'no_perm' })
  @Errors('SESSION_ORIGIN_MISMATCH', 'FORBIDDEN_STALE_PERMISSION', 'VALIDATION_MALFORMED', 'NOT_FOUND', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['ops'], summary: OPS.opsAckAlert.summary, description: OPS.opsAckAlert.description })
  @ApiParam(P.ALERT_ID)
  @ApiHeader(P.IF_MATCH)
  @ApiOkResponse({ description: '확인한 알림', headers: { ETag: { description: '알림 rev', schema: { type: 'string' } } }, schema: ref('OpsAlert') })
  @HttpCode(200)
  @Post('alerts/:alertId/ack')
  async ackAlert(@CurrentActor() me: Actor, @Param('alertId') id: string, @Headers('if-match') ifMatch: string | undefined, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const a = await this.svc.ack(me, id, ifMatch, { ip: req.ip ?? null });
    void reply.header('ETag', `"${a.rev}"`);
    return a;
  }
}
