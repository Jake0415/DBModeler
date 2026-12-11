import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBody, ApiNoContentResponse, ApiOperation } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { CLIENT_AUDIT_OPS as OPS } from './client-audit-contract.js';
import { ClientAuditService } from './client-audit.service.js';

/**
 * 클라이언트 사건 감사(T-P3-005 · F-642) — 계약 조각 client-audit.openapi.json(auditClientEvent).
 * 가드 = 사건 권한 가운데 하나(model.discard_leave = model.edit · model.erd_export = out.export, T-P3-033 · D-105 · import.template_download = model.view, T-P3-401).
 * model.view는 사용 중인 계정이면 모두 있으므로 가드는 로그인 확인과 같다 — 그 사건의 권한은 서비스가 지금 DB 계정 · 영역(시스템) 범위로 다시 본다.
 */
@Controller('audit')
export class AuditController {
  constructor(private readonly svc: ClientAuditService) {}

  @Can('model.edit', 'out.export', 'model.view')
  @Errors('FORBIDDEN_SCOPE', 'FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'CONFLICT_STATE', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED')
  @ApiOperation({ tags: ['audit'], summary: OPS.auditClientEvent.summary, description: OPS.auditClientEvent.description })
  @ApiBody({ required: true, schema: ref('ClientAuditEvent') })
  @ApiNoContentResponse({ description: '감사에 남김' })
  @HttpCode(204)
  @Post('client-events')
  async clientEvent(@CurrentActor() me: Actor, @Body() body: unknown, @Req() req: FastifyRequest): Promise<void> {
    await this.svc.record(me, body, { ip: req.ip ?? null });
  }
}
