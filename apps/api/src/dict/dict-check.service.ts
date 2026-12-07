import { Injectable } from '@nestjs/common';
import type { Actor } from '@neodb/domain';
import { fail } from '../common/errors.js';

/** 사전 신청 미리 검사 · 변경 내역(T-P2-202b, D-036) — 껍데기(첫 커밋): 계약 경로만, 구현은 다음 커밋 */
@Injectable()
export class DictCheckService {
  async check(_actor: Actor, _body: unknown): Promise<never> {
    throw fail('SERVER_INTERNAL');
  }
  async listChanges(_actor: Actor, _query: Record<string, unknown>): Promise<never> {
    throw fail('SERVER_INTERNAL');
  }
}
