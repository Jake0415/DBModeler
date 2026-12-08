// 사전 신청 전이 → 영향 머리 stale(T-P2-502 수정 1 — TP2502-01). 빈 틀.
import type { Db } from '@neodb/db';
import type { JobSender } from '../jobs/registry.js';
import type { OutboxHandler } from '../jobs/outbox.js';
import type { Logger } from '../log.js';

export interface ApprMarkResult { type: string | null; refs: number; heads: number; marked: number }
export async function markApprAffected(_db: Db, _docId: string): Promise<ApprMarkResult> {
  return { type: null, refs: 0, heads: 0, marked: 0 };
}
export function createJudgeApprHandler(_o: { getDb: () => Db; getSender: () => JobSender; log?: Logger }): OutboxHandler {
  return async () => {};
}
