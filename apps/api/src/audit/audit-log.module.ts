import { Module } from '@nestjs/common';
import { AuditLogController } from './audit-log.controller.js';
import { AuditLogService } from './audit-log.service.js';
import { AuditController } from './client-audit.controller.js';
import { ClientAuditService } from './client-audit.service.js';

/** 감사 로그 조회(읽기만) + 클라이언트 사건 감사(F-642 — 허용 사건 한 줄 쓰기). 업무 변경 감사 쓰기는 common/audit.service.ts(업무 변경과 같은 트랜잭션) */
@Module({ controllers: [AuditLogController, AuditController], providers: [AuditLogService, ClientAuditService] })
export class AuditLogModule {}
