import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import type { Db } from '../common/db.provider.js';
import type { CompareRowDb } from './dict-compare.js';

/*
 * 사전 시점 비교 · 반영 순번 읽기(T-P5-301) — 원천은 변경 내역(@neodb/db listDictChanges)과 같은 반영 행:
 * 사전 결재 문서(type dict) 완료(step done) · 항목 status applied, 반영 시각 = documents.done_at, 반영 순번 = doc_items.applied_seq(0045).
 */
type Q = Db | DbTx;

/** (a, b] 사이 반영 행 — 반영 시각 → 반영 순번 순(같은 시각이면 작은 순번이 먼저). 시각 경계의 최종 판정은 rules dictCompare가 한다 */
export async function loadCompareRows(db: Q, aIso: string, bIso: string): Promise<CompareRowDb[]> {
  const r = await db.execute<{
    at: Date | string; item: string; item_id: string | null; kind: CompareRowDb['kind']; op: CompareRowDb['act'];
    before: Record<string, unknown> | null; after: Record<string, unknown> | null; doc_id: string; seq: string | number | null;
  }>(sql`select d.done_at as at, coalesce(di.after->>'name', di.name) as item, coalesce(di.item_id, di.after->>'id') as item_id, di.kind, di.op,
      di.before, di.after, di.doc_id, di.applied_seq as seq
    from appr.doc_items di join appr.documents d on d.id = di.doc_id
    where d.type = 'dict' and d.step = 'done' and di.status = 'applied'
      and d.done_at > ${aIso}::timestamptz and d.done_at <= (${bIso}::timestamptz + interval '1 millisecond')
    order by d.done_at, di.applied_seq nulls last, di.doc_id, di.seq`);
  return r.rows.map((x) => ({
    at: new Date(x.at).toISOString(), item: x.item, itemId: x.item_id, kind: x.kind, act: x.op,
    before: x.before, after: x.after, docId: x.doc_id, seq: x.seq === null ? 0 : Number(x.seq),
  }));
}

/** 공표 차수 · 시각(시점 목록 — rules dictComparePoints) */
export async function loadPublications(db: Q): Promise<Array<{ round: number; at: string }>> {
  const r = await db.execute<{ round: number; at: Date | string }>(sql`select round, at from dict.publications order by round`);
  return r.rows.map((x) => ({ round: Number(x.round), at: new Date(x.at).toISOString() }));
}

/** 반영 순번(DictChange.seq) — (신청 번호, 항목 키)마다. 없으면(0045 이전 · 공표 행) 지도에 없다 */
export async function loadAppliedSeq(db: Q, items: ReadonlyArray<{ docId: string; itemKey: string }>): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const docs = [...new Set(items.map((x) => x.docId))];
  if (!docs.length) return out;
  const r = await db.execute<{ doc_id: string; key: string; seq: string | number | null }>(
    sql`select doc_id, key, applied_seq as seq from appr.doc_items where doc_id = any(${sql.param(docs)}::text[]) and applied_seq is not null`,
  );
  for (const x of r.rows) if (x.seq !== null) out.set(seqKey(x.doc_id, x.key), Number(x.seq));
  return out;
}
export const seqKey = (docId: string, itemKey: string) => `${docId}\u0000${itemKey}`;
