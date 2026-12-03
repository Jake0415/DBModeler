import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiQuery } from '@nestjs/swagger';
import type { Actor } from '@neodb/domain';
import { Can, CurrentActor } from '../auth/guards.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { AuditLogService } from './audit-log.service.js';
import { AUDIT_LIST_KINDS } from './kinds.js';
import { AUDIT_LIST_LIMIT_DEFAULT, AUDIT_LIST_LIMIT_MAX, AUDIT_PERIODS, AUDIT_Q_MAX, parseAuditListQuery } from './query.js';

/** 감사 로그 목록(SC-58 · 목업 audit.html) — 기간 · 종류 · 검색 · 커서 페이지, 최근 순 */
@Controller('audit')
export class AuditLogController {
  constructor(private readonly audit: AuditLogService) {}

  @Can('audit.view')
  @Errors('VALIDATION_MALFORMED')
  @ApiQuery({ name: 'period', required: false, description: '기간 — 최근 30일 · 최근 1년 · 전체(서버 시각 기준)', schema: { type: 'string', enum: [...AUDIT_PERIODS], default: '30' } })
  @ApiQuery({ name: 'kind', required: false, description: '종류(목업 칩) — 비우면 전체. 영구 삭제(purge)는 영구 삭제 기록 표가 생기기 전까지 0건', schema: { type: 'string', enum: [...AUDIT_LIST_KINDS] } })
  @ApiQuery({ name: 'q', required: false, description: `사용자 · 대상 · 내용 · 사유 부분 일치(단어 모두 · ${AUDIT_Q_MAX}자까지)`, schema: { type: 'string', maxLength: AUDIT_Q_MAX } })
  @ApiQuery({ name: 'cursor', required: false, description: '앞 응답의 nextCursor(첫 페이지는 비움)', schema: { type: 'string' } })
  @ApiQuery({ name: 'limit', required: false, description: `한 번에 받을 수(기본 ${AUDIT_LIST_LIMIT_DEFAULT} · 최대 ${AUDIT_LIST_LIMIT_MAX})`, schema: { type: 'integer', minimum: 1, maximum: AUDIT_LIST_LIMIT_MAX, default: AUDIT_LIST_LIMIT_DEFAULT } })
  @ApiOkResponse({ description: '감사 로그 한 페이지 — 최근 순(at · id 내림차순) · 기간 안 수 · 맞은 수 · 더 오래된 수', schema: ref('AuditEventPage') })
  @Get('events')
  listEvents(@CurrentActor() me: Actor, @Query() query: Record<string, unknown>) {
    return this.audit.list(me, parseAuditListQuery(query));
  }
}
