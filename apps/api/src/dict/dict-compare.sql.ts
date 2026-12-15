import { sql, type SQL } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import type { Db } from '../common/db.provider.js';
import { isoMicros, microIso, type CompareRowDb } from './dict-compare.js';

/*
 * 사전 시점 비교 · 반영 순번 읽기(T-P5-301) — 원천은 변경 내역(@neodb/db listDictChanges)과 같은 반영 행:
 * 사전 결재 문서(type dict) 완료(step done) · 항목 status applied, 반영 시각 = documents.done_at, 반영 순번 = doc_items.applied_seq(0045).
 */
type Q = Db | DbTx;

/** timestamptz → UTC ISO 글자(마이크로초 6자리) — Date(밀리초)로 바꾸지 않는다(TP5301-05) */
const usIso = (col: SQL) => sql`to_char(${col} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/**
 * (a, b] 사이 반영 행 — 시각 경계 · 순서는 마이크로초(timestamptz 그대로, a · b도 글자 그대로 넘긴다). 순서 = 반영 시각 → 같은 시각이면 반영 순번(작은 것이 먼저).
 * 행의 seq = 이 순서의 차례(1부터) — rules dictCompare(밀리초로 견줌)가 같은 밀리초 안에서도 이 순서를 따르게(TP5301-05).
 */
export async function loadCompareRows(db: Q, aIso: string, bIso: string): Promise<CompareRowDb[]> {
  const r = await db.execute<{
    at: string; item: string; item_id: string | null; kind: CompareRowDb['kind']; op: CompareRowDb['act'];
    before: Record<string, unknown> | null; after: Record<string, unknown> | null; doc_id: string;
  }>(sql`select ${usIso(sql`d.done_at`)} as at, coalesce(di.after->>'name', di.name) as item, coalesce(di.item_id, di.after->>'id') as item_id, di.kind, di.op,
      di.before, di.after, di.doc_id
    from appr.doc_items di join appr.documents d on d.id = di.doc_id
    where d.type = 'dict' and d.step = 'done' and di.status = 'applied'
      and d.done_at > ${aIso}::timestamptz and d.done_at <= ${bIso}::timestamptz
    order by d.done_at, di.applied_seq nulls last, di.doc_id, di.seq`);
  return r.rows.map((x, i) => ({
    at: microIso(isoMicros(x.at)), item: x.item, itemId: x.item_id, kind: x.kind, act: x.op,
    before: x.before, after: x.after, docId: x.doc_id, seq: i + 1,
  }));
}

/** 공표 차수 · 시각(시점 목록 — rules dictComparePoints). 시각은 마이크로초까지 */
export async function loadPublications(db: Q): Promise<Array<{ round: number; at: string }>> {
  const r = await db.execute<{ round: number; at: string }>(sql`select round, ${usIso(sql`at`)} as at from dict.publications order by round`);
  return r.rows.map((x) => ({ round: Number(x.round), at: microIso(isoMicros(x.at)) }));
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
