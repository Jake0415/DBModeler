/**
 * 엑셀 일괄 묶음의 공개 조회(T-P3-103) — 결재 목록 · 상세의 batch 칸(계약 approvals ApprovalBatchRef)과 묶음 응답의 docs가 같이 쓴다.
 * 묶음 표(intake.dict_batches)는 dict-batch 모듈 것 — 결재 모듈은 이 함수로만 읽는다(설계 §3 모듈은 자기 표만).
 *
 * 행 숫자(sub)는 문서별 신청 시점 집계(TP3103-07 — 재판정 · 반려 뒤 보정으로 묶음 행이 바뀌어도 이전 문서 숫자는 그대로, 왕복 §7 결재함 건수 일치).
 * 조정자 결정(수정 1): 신청된 문서의 항목은 신청 뒤 바뀌지 않으므로 그 문서의 appr.doc_items에서 센다 —
 * - 단어 · 도메인 · 용어(행 하나 = 항목 하나): 미사용 = retire 항목 수, 신규 + 고른 후보 = add 항목 수, 변경 + 파일 값을 고른 충돌 = change 항목 수.
 * - 항목으로 셀 수 없는 칸(고른 후보 · 충돌의 나눔, 보류 · 제외, 코드값 파일의 행 수 — 코드 그룹 하나 = 항목 하나)은 신청 때 첫 항목 after의 서버 칸
 *   batchSub(apply.sql AFTER_BATCH_SUB_KEY — 신청 때 한 번 쓰고 반영도 남긴다)에서. 고른 후보 · 충돌은 add · change 수에서 뺀다.
 */
import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import type { Actor, DictBatchDocSub, DictBatchKind } from '@neodb/domain';
import { canUser } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import type { Db } from '../common/db.provider.js';
import { AFTER_BATCH_SUB_KEY } from '../approvals/apply.sql.js';

type Q = Db | DbTx;
const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;
const uuids = (xs: readonly string[]) => sql`${sql.param([...xs])}::uuid[]`;
const tarr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;

export interface ApprovalBatchRefDto { id: string; no: string; part: number; kind: DictBatchKind; fileName: string | null; baselineId: string | null; sub: DictBatchDocSub }

export const EMPTY_SUB: DictBatchDocSub = { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 };
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v ?? 0) || 0);

/** 문서별 신청 시점 행 숫자 — 키 = 문서 ID. kind = 그 문서 묶음의 종류 */
export async function docSubs(q: Q, docs: ReadonlyArray<{ id: string; kind: DictBatchKind }>): Promise<Map<string, DictBatchDocSub>> {
  const out = new Map<string, DictBatchDocSub>();
  if (!docs.length) return out;
  const r = rowsOf<{ doc_id: string; add: number; change: number; retire: number; sub: Record<string, unknown> | null }>(await q.execute(sql`
    select i.doc_id,
      count(*) filter (where i.op = 'add')::int as add,
      count(*) filter (where i.op = 'change')::int as change,
      count(*) filter (where i.op = 'retire')::int as retire,
      (array_agg(i.after -> ${AFTER_BATCH_SUB_KEY}::text order by i.seq))[1] as sub
    from appr.doc_items i where i.doc_id = any(${tarr(docs.map((d) => d.id))}) group by i.doc_id`));
  const kindOf = new Map(docs.map((d) => [d.id, d.kind]));
  for (const x of r) {
    const s = x.sub ?? {};
    const pick = num(s.pick), conflict = num(s.conflict);
    const sub: DictBatchDocSub = kindOf.get(x.doc_id) === 'code'
      ? { new: num(s.new), chg: num(s.chg), pick, conflict, unuse: num(s.unuse), hold: num(s.hold), ex: num(s.ex) }
      : { new: Math.max(0, x.add - pick), chg: Math.max(0, x.change - conflict), pick, conflict, unuse: x.retire, hold: num(s.hold), ex: num(s.ex) };
    out.set(x.doc_id, sub);
  }
  return out;
}

/** 문서 → 묶음 참조(엑셀 일괄 문서만 — 바구니 문서는 Map에 없다). 원본 파일 이름은 올린 사람 · excel.viewall만(묶음 읽기 batchFor와 같은 조건) */
export async function loadBatchRefs(q: Q, me: Actor, docs: ReadonlyArray<{ id: string; batchId?: string | null; batchPart?: number | null }>): Promise<Map<string, ApprovalBatchRefDto>> {
  const linked = docs.filter((d) => d.batchId);
  if (!linked.length) return new Map();
  const ids = [...new Set(linked.map((d) => d.batchId!))];
  const bs = rowsOf<{ id: string; no: string; kind: DictBatchKind; by: string; file_name: string; baseline_id: string | null }>(
    await q.execute(sql`select id, no, kind, by, file_name, baseline_id from intake.dict_batches where id = any(${uuids(ids)})`));
  const byId = new Map(bs.map((b) => [b.id, b]));
  const subs = await docSubs(q, linked.flatMap((d) => { const b = byId.get(d.batchId!); return b ? [{ id: d.id, kind: b.kind }] : []; }));
  const out = new Map<string, ApprovalBatchRefDto>();
  const viewAll = canUser(baseCtx(), me, 'excel.viewall');
  for (const d of linked) {
    const b = byId.get(d.batchId!);
    if (b) out.set(d.id, { id: b.id, no: b.no, part: Number(d.batchPart ?? 0), kind: b.kind, fileName: viewAll || b.by === me.id ? b.file_name : null, baselineId: b.baseline_id, sub: subs.get(d.id) ?? { ...EMPTY_SUB } });
  }
  return out;
}
