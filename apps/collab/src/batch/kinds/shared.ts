// 종류 처리기 공용 — 쿼리 결과 행 · change_batches 행에서 응답 만들기(멱등 재응답의 근거 = DB).
import { sql } from 'drizzle-orm';
import type { BatchReply } from '@neodb/model-doc';
import type { DbTx } from '@neodb/db';

export const rowsOf = <T>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? (r as T[]));

/** change_batches 행 → 응답(replayed = true). 없으면 null */
export async function replyOf(q: DbTx, changeBatchId: string): Promise<BatchReply | null> {
  const [cb] = rowsOf<{ id: string; seq_from: string; seq_to: string | null; created_ids: string[]; linked_rel_ids: string[] }>(
    await q.execute(sql`select id, seq_from, seq_to, created_ids, linked_rel_ids from model.change_batches where id = ${changeBatchId}`));
  if (!cb) return null;
  return { seqFrom: Number(cb.seq_from), seqTo: Number(cb.seq_to ?? cb.seq_from), changeBatchId: cb.id, createdIds: cb.created_ids ?? [], linkedRelIds: cb.linked_rel_ids ?? [], replayed: true };
}
