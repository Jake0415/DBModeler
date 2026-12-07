import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ApprovalsModule } from './approvals/approvals.module.js';
import { AuditLogModule } from './audit/audit-log.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { DictModule } from './dict/dict.module.js';
import { AuthController } from './auth/auth.controller.js';
import { AppGuard } from './auth/guards.js';
import { SessionService } from './auth/session.service.js';
import { SessionSweeper } from './auth/session.sweeper.js';
import { AuditService } from './common/audit.service.js';
import { DbModule } from './common/db.provider.js';
import { DomainErrorFilter } from './common/error.filter.js';
import { SessRevListener } from './common/sess-rev.listener.js';
import { HealthController } from './health.controller.js';
import { IamController } from './iam/iam.controller.js';
import { UsersService } from './iam/users.service.js';

@Module({
  imports: [DbModule, AuditLogModule, DictModule, CatalogModule, ApprovalsModule],
  // 설정 › 사용자(iam/ — T-P1-05)는 회수(SessionService) · 같은 트랜잭션 감사(AuditService)를 같은 인스턴스로 써야 해서 여기에 함께 둔다
  controllers: [HealthController, AuthController, IamController],
  providers: [SessRevListener, SessionService, SessionSweeper, AuditService, UsersService, { provide: APP_GUARD, useClass: AppGuard },
    // 오류 응답은 모두 domain 모양(F-138) — 프레임워크 기본 응답(404 · 본문 해석 · 처리 못 한 예외)까지
    { provide: APP_FILTER, useClass: DomainErrorFilter }],
})
export class AppModule {}
