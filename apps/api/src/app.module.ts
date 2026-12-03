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

@Module({
  imports: [DbModule, AuditLogModule],
  controllers: [HealthController, AuthController],
  providers: [SessRevListener, SessionService, SessionSweeper, AuditService, { provide: APP_GUARD, useClass: AppGuard }],
})
export class AppModule {}
