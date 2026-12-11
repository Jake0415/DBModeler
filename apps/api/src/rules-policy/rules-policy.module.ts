import { Module } from '@nestjs/common';
import { RulePolicyController } from './rules-policy.controller.js';
import { RulesPolicyService } from './rules-policy.service.js';

/** 검수 기준(T-P3-302) — 판 조회 · 저장 · 저장 전 영향 · 변경 제안. 다른 모듈은 policy-read.ts로 지금 판을 읽는다 */
@Module({ controllers: [RulePolicyController], providers: [RulesPolicyService] })
export class RulesPolicyModule {}
