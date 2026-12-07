import { Module } from '@nestjs/common';
import { APPR_APPLY } from './apply.port.js';
import { ApplyService } from './apply.service.js';
import { ApprovalsController } from './approvals.controller.js';
import { ApprovalsService } from './approvals.service.js';
import { APPR_ITEM_CHECK, NoItemCheck } from './item-check.port.js';

/**
 * approvals(T-P2-202) — 결재 상태 머신(트랜잭션 주인, 설계 §13.5) · 결재함 · 결재 정책.
 * 반영 포트 APPR_APPLY: apply.service(T-P2-203 — 재검사 · 사전 반영 · 변경 내역 · 예약 해제 · 반영 감사 · dict.applied outbox).
 * 신청 검사 포트 APPR_ITEM_CHECK(D-036): 201b 전에는 NoItemCheck(막음 없음), 201b 뒤 rules checkItem으로.
 */
@Module({
  controllers: [ApprovalsController],
  providers: [ApprovalsService, { provide: APPR_APPLY, useClass: ApplyService }, { provide: APPR_ITEM_CHECK, useClass: NoItemCheck }],
})
export class ApprovalsModule {}
