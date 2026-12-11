import { Module } from '@nestjs/common';
import { CandidatesController } from './candidates.controller.js';
import { CandidatesService } from './candidates.service.js';

/** 후보 큐(T-P3-202a) — 목록 · 등록 · 상세 · 처리. 신청으로 전환(candLinks)은 approvals가 candidate-links.ts를 같은 트랜잭션에서 부른다 */
@Module({ controllers: [CandidatesController], providers: [CandidatesService] })
export class CandidatesModule {}
