import { Module } from '@nestjs/common';
import { APPR_APPLY } from './apply.port.js';
import { ApplyService } from './apply.service.js';
import { ApprovalsController } from './approvals.controller.js';
import { ApprovalsService } from './approvals.service.js';
import { APPR_ITEM_CHECK, RulesItemCheck } from './item-check.port.js';
import { APPR_MODEL_EFFECTS, ModelEffectsService } from './model-effects.js';
import { ModelVersionsModule } from '../model-versions/model-versions.module.js';

/**
 * approvals(T-P2-202) — 결재 상태 머신(트랜잭션 주인, 설계 §13.5) · 결재함 · 결재 정책.
 * 반영 포트 APPR_APPLY: apply.service(T-P2-203 — 재검사 · 사전 반영 · 변경 내역 · 예약 해제 · 반영 감사 · dict.applied outbox).
 * 모델 부수 효과 포트 APPR_MODEL_EFFECTS(T-P2-605): 모델 문서 마지막 승인 확정 · 반려 · 회수 편집 복귀(model-effects.ts — 재검사 자리는 602가 묶음).
 * 신청 검사 포트 APPR_ITEM_CHECK(D-036): rules checkItem(RulesItemCheck — T-P2-202b) 하나 — 신청(ApprovalsService)과 반영 직전 재검사(ApplyService, T-P2-203b · F-378)가 같이 쓴다.
 */
@Module({
  imports: [ModelVersionsModule],
  controllers: [ApprovalsController],
  // 엑셀 일괄 신청(T-P3-103 dict-batch)이 같은 트랜잭션에서 사전 신청 공개 명령(createDict)을 부른다(§13.4 · §13.5)
  exports: [ApprovalsService],
  providers: [ApprovalsService, { provide: APPR_APPLY, useClass: ApplyService }, { provide: APPR_ITEM_CHECK, useClass: RulesItemCheck }, { provide: APPR_MODEL_EFFECTS, useClass: ModelEffectsService }],
})
export class ApprovalsModule {}
