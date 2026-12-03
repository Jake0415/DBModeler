import { Module } from '@nestjs/common';
import { AuditLogController } from './audit-log.controller.js';
import { AuditLogService } from './audit-log.service.js';

/** 감사 로그 조회(읽기만) — 쓰기는 common/audit.service.ts(업무 변경과 같은 트랜잭션) */
@Module({ controllers: [AuditLogController], providers: [AuditLogService] })
export class AuditLogModule {}
