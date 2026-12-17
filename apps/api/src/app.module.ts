import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ApprovalsModule } from './approvals/approvals.module.js';
import { AuditLogModule } from './audit/audit-log.module.js';
import { CandidatesModule } from './candidates/candidates.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { AreaLifeModule } from './area-life/area-life.module.js';
import { OpsModule } from './ops/ops.module.js';
import { DictModule } from './dict/dict.module.js';
import { ModelImportsModule } from './model-imports/model-imports.module.js';
import { CrossAreaModule } from './model-cross-area/cross-area.module.js';
import { EntityLibraryModule } from './entity-library/entity-library.module.js';
import { DictBatchModule } from './dict-batch/dict-batch.module.js';
import { OutputsModule } from './outputs/outputs.module.js';
import { ModelVersionsModule } from './model-versions/model-versions.module.js';
import { StdAlignModule } from './std-align/std-align.module.js';
import { ModelCheckpointsModule } from './model-checkpoints/model-checkpoints.module.js';
import { PublicationsModule } from './publications/publications.module.js';
import { SearchModule } from './search/search.module.js';
import { TypesModule } from './types/types.module.js';
import { RulesPolicyModule } from './rules-policy/rules-policy.module.js';
import { TermWizardModule } from './term-wizard/term-wizard.module.js';
import { CommonEditionsModule } from './common-editions/common-editions.module.js';
import { DbcatModule } from './dbcat/dbcat.module.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthPolicyService } from './auth/auth-policy.service.js';
import { AuthSsoController } from './auth/sso.controller.js';
import { SsoService } from './auth/sso.service.js';
import { AppGuard } from './auth/guards.js';
import { SessionService } from './auth/session.service.js';
import { SessionSweeper } from './auth/session.sweeper.js';
import { AuditService } from './common/audit.service.js';
import { DbModule } from './common/db.provider.js';
import { DomainErrorFilter } from './common/error.filter.js';
import { IdempotencyInterceptor } from './common/idempotency.interceptor.js';
import { IdempotencySweeper } from './common/idempotency.sweeper.js';
import { SessRevListener } from './common/sess-rev.listener.js';
import { HealthController } from './health.controller.js';
import { IamController } from './iam/iam.controller.js';
import { UsersService } from './iam/users.service.js';
import { EventsHub } from './notify/events.hub.js';
import { EventsController, NotifyController } from './notify/notify.controller.js';
import { NotifyService } from './notify/notify.service.js';
import { AdminRequestsService } from './org/admin-requests.service.js';
import { OrgController } from './org/org.controller.js';
import { OrgService } from './org/org.service.js';
import { IamController as IamMeController } from './iam/me.controller.js';
import { IamController as IamExtraController } from './iam/iam-extra.controller.js';
import { HomeController } from './home/home.controller.js';
import { HomeService } from './home/home.service.js';
import { MeService } from './iam/me.service.js';
import { MeProfileService } from './iam/me-profile.service.js';
import { OrgController as OrgMailController } from './org/mail.controller.js';
import { MailService } from './org/mail.service.js';

@Module({
  imports: [DbModule, AuditLogModule, DictModule, CatalogModule, ApprovalsModule, DictBatchModule, ModelImportsModule, OutputsModule, ModelVersionsModule, StdAlignModule, ModelCheckpointsModule, SearchModule, CandidatesModule, PublicationsModule, RulesPolicyModule, TypesModule, TermWizardModule, CommonEditionsModule, DbcatModule, CrossAreaModule, EntityLibraryModule, AreaLifeModule, OpsModule],
  // 설정 › 사용자(iam/ — T-P1-05)는 회수(SessionService) · 같은 트랜잭션 감사(AuditService)를 같은 인스턴스로 써야 해서 여기에 함께 둔다
  // 알림 · SSE(notify/ — T-P3-702)도 세션 확인(SessionService) · 회수 수신(SessRevListener)을 같은 인스턴스로 쓴다
  // 기관 · 사업 · 관리 변경 확인 요청(org/ — T-P4-102)도 회수(SessionService — 역할 확인 · 사업 종료 sess_rev)를 같은 인스턴스로 쓴다
  controllers: [HealthController, AuthController, AuthSsoController, IamController, NotifyController, EventsController, OrgController, OrgMailController, IamMeController, IamExtraController, HomeController],
  providers: [SessRevListener, SessionService, SsoService, AuthPolicyService, SessionSweeper, IdempotencySweeper, IdempotencyInterceptor, AuditService, UsersService, NotifyService, EventsHub, OrgService, AdminRequestsService, MailService, MeService, MeProfileService, HomeService, { provide: APP_GUARD, useClass: AppGuard },
    // 오류 응답은 모두 domain 모양(F-138) — 프레임워크 기본 응답(404 · 본문 해석 · 처리 못 한 예외)까지
    { provide: APP_FILTER, useClass: DomainErrorFilter },
    // 계약에 Idempotency-Key가 있는 operation만 — 같은 키 재전송 = 첫 응답(05 §1 · T-P2-011). 가드 뒤에 돈다
    { provide: APP_INTERCEPTOR, useExisting: IdempotencyInterceptor }],
})
export class AppModule {}
