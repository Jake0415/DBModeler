/** 공통표준 묶음의 공개 조회(T-P3-602a) — 결재 목록 · 상세의 common 칸(계약 approvals ApprovalCommon). 결재 모듈은 묶음 표를 이 함수로만 읽는다 */
import { inArray } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import type { CommonApplyState } from '@neodb/domain';
import type { Db } from '../common/db.provider.js';

const B = schema.commonBatches;
export interface CommonApplyDto { state: CommonApplyState; done: number; error: string | null; at: string | null }
export interface ApprovalCommonDto { batchId: string; no: string; ver: string; round: number; apply: CommonApplyDto }

export const applyDto = (b: Pick<typeof B.$inferSelect, 'applyState' | 'applyDone' | 'applyError' | 'appliedAt'>): CommonApplyDto =>
  ({ state: b.applyState, done: b.applyDone, error: b.applyError, at: b.appliedAt?.toISOString() ?? null });
/** 반영 중 — 이 동안 그 문서의 결재 처리를 막는다(409 applying) */
export const isApplying = (c: ApprovalCommonDto | undefined): boolean => c?.apply.state === 'queued' || c?.apply.state === 'running';

/** 문서 → 묶음(공통표준 신청 문서만) */
export async function loadCommonRefs(q: Db | DbTx, docs: ReadonlyArray<{ id: string; commonBatchId?: string | null }>): Promise<Map<string, ApprovalCommonDto>> {
  const ids = [...new Set(docs.flatMap((d) => d.commonBatchId ?? []))];
  if (!ids.length) return new Map();
  const by = new Map((await q.select().from(B).where(inArray(B.id, ids))).map((b) => [b.id, b]));
  return new Map(docs.flatMap((d): Array<[string, ApprovalCommonDto]> => {
    const b = d.commonBatchId ? by.get(d.commonBatchId) : undefined;
    return b ? [[d.id, { batchId: b.id, no: b.no, ver: b.ver, round: b.round ?? 0, apply: applyDto(b) }]] : [];
  }));
}
