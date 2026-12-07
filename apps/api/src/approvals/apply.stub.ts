import { Injectable } from '@nestjs/common';
import { AppError } from '../common/errors.js';
import { ERRORS } from '@neodb/domain';
import type { ApplyResult, ApprApplyPort } from './apply.port.js';

/**
 * 반영 포트 임시 구현(T-P2-203 전) — 마지막 승인은 500 SERVER_INTERNAL ‘반영 준비 중(T-P2-203)’으로 막는다(트랜잭션 전체 롤백 — 문서 그대로).
 * T-P2-203이 approvals.module.ts의 바인딩 한 줄을 apply.service.ts로 바꾸고 이 파일을 지운다.
 */
@Injectable()
export class ApplyStub implements ApprApplyPort {
  async applyFinal(): Promise<ApplyResult> {
    throw new AppError(ERRORS.SERVER_INTERNAL.status, 'SERVER_INTERNAL', '반영 준비 중(T-P2-203) — 사전 반영이 아직 연결되지 않아 최종 승인하지 않았습니다', undefined, { reason: 'apply_not_ready' });
  }
}
