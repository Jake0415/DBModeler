import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuditLogModule } from './audit/audit-log.module.js';
import { AuthController } from './auth/auth.controller.js';
import { AppGuard } from './auth/guards.js';
import { SessionService } from './auth/session.service.js';
import { SessionSweeper } from './auth/session.sweeper.js';
import { AuditService } from './common/audit.service.js';
import { DbModule } from './common/db.provider.js';
import { SessRevListener } from './common/sess-rev.listener.js';
import { HealthController } from './health.controller.js';
import { IamController } from './iam/iam.controller.js';
import { UsersService } from './iam/users.service.js';

@Module({
  imports: [DbModule, AuditLogModule],
  // 설정 › 사용자(iam/ — T-P1-05)는 회수(SessionService) · 같은 트랜잭션 감사(AuditService)를 같은 인스턴스로 써야 해서 여기에 함께 둔다
  controllers: [HealthController, AuthController, IamController],
  providers: [SessRevListener, SessionService, SessionSweeper, AuditService, UsersService, { provide: APP_GUARD, useClass: AppGuard }],
})
export class AppModule {}
