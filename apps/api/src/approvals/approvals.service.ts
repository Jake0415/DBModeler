import { Injectable } from '@nestjs/common';
import type { Actor, ApprAct } from '@neodb/domain';
import { fail } from '../common/errors.js';

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev(세션이 없으면 null) */
export interface WriteOrigin { ip: string | null; rev: number | null }

/** 껍데기(T-P2-202 할 일 1) — 상태 머신은 다음 커밋 */
@Injectable()
export class ApprovalsService {
  create(_me: Actor, _body: unknown, _o: WriteOrigin): Promise<{ rev: number }> { return Promise.reject(fail('SERVER_INTERNAL')); }
  list(_me: Actor, _q: Record<string, unknown>): Promise<unknown> { return Promise.reject(fail('SERVER_INTERNAL')); }
  get(_me: Actor, _id: string): Promise<{ rev: number }> { return Promise.reject(fail('SERVER_INTERNAL')); }
  act(_me: Actor, _id: string, _act: Exclude<ApprAct, 'recheck_fail'>, _ifMatch: string | undefined, _body: unknown, _o: WriteOrigin): Promise<{ rev: number }> { return Promise.reject(fail('SERVER_INTERNAL')); }
  getPolicy(_me: Actor): Promise<{ ver: number }> { return Promise.reject(fail('SERVER_INTERNAL')); }
  updatePolicy(_me: Actor, _ifMatch: string | undefined, _body: unknown, _o: WriteOrigin): Promise<{ ver: number }> { return Promise.reject(fail('SERVER_INTERNAL')); }
}
