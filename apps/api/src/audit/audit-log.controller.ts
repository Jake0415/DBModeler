import { Controller, Get, Query, Req, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiQuery } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { AUDIT_EXPORT_ANCHOR_PARAM, AUDIT_EXPORT_PART_PARAM, AUDIT_LOG_OPS as OPS } from './audit-log-contract.js';
import { AUDIT_EXPORT_ACT, AUDIT_EXPORT_ANCHOR_HEADER, AUDIT_EXPORT_MAX, AuditLogService, parseAuditExportAnchor, parseAuditExportPart } from './audit-log.service.js';
import { AUDIT_LIST_KINDS } from './kinds.js';
import { AUDIT_LIST_LIMIT_DEFAULT, AUDIT_LIST_LIMIT_MAX, AUDIT_PERIODS, AUDIT_Q_MAX, parseAuditListQuery } from './query.js';
import { IAM_USERS_PARAMS } from '../iam/iam-users-contract.js';

/** 정확 일치 질의(F-1529 — iam-users 조각 AuditAct · AuditTarget 정의 그대로, x-adds-to 칸만 뺌) */
const { 'x-adds-to': _a, ...AUDIT_ACT_Q } = IAM_USERS_PARAMS.AuditAct;
const { 'x-adds-to': _t, ...AUDIT_TARGET_Q } = IAM_USERS_PARAMS.AuditTarget;

/** 감사 로그 목록(SC-58 · 목업 audit.html) — 기간 · 종류 · 검색 · 커서 페이지, 최근 순 */
@Controller('audit')
export class AuditLogController {
  constructor(private readonly audit: AuditLogService) {}

  @Can('audit.view')
  @Errors('VALIDATION_MALFORMED')
  @ApiQuery({ name: 'period', required: false, description: '기간 — 최근 30일 · 최근 1년(한국 날짜로 오늘에서 N일 전 날의 0시부터) · 전체. 위 경계 없음(서버 시각 뒤 기록도 맨 위에 보인다)', schema: { type: 'string', enum: [...AUDIT_PERIODS], default: '30' } })
  @ApiQuery({ name: 'kind', required: false, description: '종류(목업 칩) — 비우면 전체. 영구 삭제(purge)는 영구 삭제 기록 표가 생기기 전까지 0건', schema: { type: 'string', enum: [...AUDIT_LIST_KINDS] } })
  @ApiQuery({ name: 'q', required: false, description: `사용자 · 대상 · 내용 · 사유 부분 일치(단어 모두 · ${AUDIT_Q_MAX}자까지). 검색어와 칸 모두 NFC · 전각 → 반각 · 소문자 · 띄어쓰기 무시. NUL 글자는 400`, schema: { type: 'string', maxLength: AUDIT_Q_MAX } })
  @ApiQuery({ name: 'cursor', required: false, description: '앞 응답의 nextCursor(첫 페이지는 비움) — 같은 기간 · 종류 · 검색어에서만 쓴다(다르면 400)', schema: { type: 'string' } })
  @ApiQuery({ name: 'limit', required: false, description: `한 번에 받을 수(기본 ${AUDIT_LIST_LIMIT_DEFAULT} · 최대 ${AUDIT_LIST_LIMIT_MAX})`, schema: { type: 'integer', minimum: 1, maximum: AUDIT_LIST_LIMIT_MAX, default: AUDIT_LIST_LIMIT_DEFAULT } })
  @ApiOperation({ tags: ['AuditLog'], summary: OPS.auditLogListEvents.summary, description: OPS.auditLogListEvents.description })
  @ApiOkResponse({ description: '감사 로그 한 페이지 — 최근 순(at · id 내림차순) · 기간 안 수 · 맞은 수 · 더 오래된 수', schema: ref('AuditEventPage') })
  @ApiQuery(AUDIT_ACT_Q as never)
  @ApiQuery(AUDIT_TARGET_Q as never)
  @Get('events')
  listEvents(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>) {
    return this.audit.list(me, parseAuditListQuery(query));
  }

  // 감사 로그 내보내기(F-195 · T-P4-202 · D-150) — 목록과 같은 쿼리(기간 · 종류 · 검색) · 같은 범위 판정, 커서 없이 맞은 행 전부. 내보내기 감사를 남긴 뒤에만 파일을 준다
  @Can('audit.view')
  @Errors('VALIDATION_MALFORMED', 'SERVER_AUDIT_FAILED', 'AUDIT_EXPORT_TOO_MANY', 'VALIDATION_FORMAT')
  @ApiQuery(AUDIT_EXPORT_PART_PARAM)
  @ApiQuery(AUDIT_EXPORT_ANCHOR_PARAM)
  @ApiQuery({ name: 'period', required: false, description: '기간 — 목록과 같다', schema: { type: 'string', enum: [...AUDIT_PERIODS], default: '30' } })
  @ApiQuery({ name: 'kind', required: false, description: '종류 — 목록과 같다(비우면 전체)', schema: { type: 'string', enum: [...AUDIT_LIST_KINDS] } })
  @ApiQuery({ name: 'q', required: false, description: `검색어 — 목록과 같다(${AUDIT_Q_MAX}자까지)`, schema: { type: 'string', maxLength: AUDIT_Q_MAX } })
  @ApiOperation({ tags: ['AuditLog'], summary: OPS.auditLogExportEvents.summary, description: OPS.auditLogExportEvents.description })
  @ApiOkResponse({ description: `감사 로그 CSV(UTF-8 BOM) — 첫 줄 필터(기간 · 종류 · 검색 · 감리 범위), 둘째 줄 칸 이름, 최근 순 ${AUDIT_EXPORT_MAX}행까지. 감리는 목록과 같은 좁은 범위. 내보내기 자체가 감사 ‘${AUDIT_EXPORT_ACT}’(필터 · 행 수)`, content: { 'text/csv; charset=utf-8': { schema: { type: 'string' } } } })
  @ApiQuery(AUDIT_ACT_Q as never)
  @ApiQuery(AUDIT_TARGET_Q as never)
  @Get('events/export')
  async exportEvents(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const { cursor: _c, limit: _l, part: rawPart, anchor: rawAnchor, ...rest } = query ?? {};
    const q = parseAuditListQuery(rest);
    const part = parseAuditExportPart(rawPart);
    const anchor = parseAuditExportAnchor(rawAnchor);
    // 기준점은 422(나눠 받기 안내)에도 머리로 준다 — 이어지는 조각이 같은 집합을 나누게(TP6201-01)
    const f = await this.audit.exportCsv(me, q, typeof rest.q === 'string' ? rest.q.trim() : '', req.ip ?? null, part, new Date(), {
      anchor, onAnchor: (a) => { void reply.header(AUDIT_EXPORT_ANCHOR_HEADER, a); },
    });
    void reply.header('Content-Type', 'text/csv; charset=utf-8').header('Content-Disposition', f.disposition).header('Cache-Control', 'no-store');
    return f.body;
  }
}
