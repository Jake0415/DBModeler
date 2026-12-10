/**
 * 엑셀 일괄 묶음의 공개 조회(T-P3-103) — 결재 목록 · 상세의 batch 칸(계약 approvals ApprovalBatchRef)과 묶음 응답의 docs가 같이 쓴다.
 * 묶음 표(intake.dict_batches · dict_batch_rows)는 dict-batch 모듈 것 — 결재 모듈은 이 함수로만 읽는다(설계 §3 모듈은 자기 표만).
 * 행 숫자(sub)는 저장하지 않고 행에서 센다(rules dictBatchPlan · dictBatchDocSub와 같은 갈래 — 신청 뒤 행은 바뀌지 않는다).
 */
import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import type { DictBatchDocSub, DictBatchKind } from '@neodb/domain';
import type { Db } from '../common/db.provider.js';

type Q = Db | DbTx;
const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;
const uuids = (xs: readonly string[]) => sql`array[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::uuid[]`;

export interface ApprovalBatchRefDto { id: string; no: string; part: number; kind: DictBatchKind; fileName: string; sub: DictBatchDocSub }

/** 묶음별 결재 문서 행 숫자 — 신청(sub: 신규 · 변경 · 고른 후보 · 파일 값을 고른 충돌) · 미사용 · 보류 · 제외(나머지) */
export async function batchDocSubs(q: Q, batchIds: readonly string[]): Promise<Map<string, DictBatchDocSub>> {
  const ids = [...new Set(batchIds)];
  if (!ids.length) return new Map();
  const r = rowsOf<{ batch_id: string; new: string; chg: string; pick: string; conflict: string; unuse: string; hold: string; total: string }>(await q.execute(sql`
    select batch_id,
      count(*) filter (where st = 'new') as new,
      count(*) filter (where st = 'chg') as chg,
      count(*) filter (where st = 'pick' and pick is not null) as pick,
      count(*) filter (where st = 'conflict' and choice = 'file') as conflict,
      count(*) filter (where st = 'missing' and choice = 'unuse') as unuse,
      count(*) filter (where st in ('waitDiff', 'pre')) as hold,
      count(*) as total
    from intake.dict_batch_rows where batch_id = any(${uuids(ids)}) group by batch_id`));
  const out = new Map<string, DictBatchDocSub>();
  for (const x of r) {
    const s = { new: Number(x.new), chg: Number(x.chg), pick: Number(x.pick), conflict: Number(x.conflict), unuse: Number(x.unuse), hold: Number(x.hold), ex: 0 };
    s.ex = Number(x.total) - s.new - s.chg - s.pick - s.conflict - s.unuse - s.hold;
    out.set(x.batch_id, s);
  }
  return out;
}

const EMPTY_SUB: DictBatchDocSub = { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 };

/** 문서 → 묶음 참조(엑셀 일괄 문서만 — 바구니 문서는 Map에 없다) */
export async function loadBatchRefs(q: Q, docs: ReadonlyArray<{ id: string; batchId?: string | null; batchPart?: number | null }>): Promise<Map<string, ApprovalBatchRefDto>> {
  const linked = docs.filter((d) => d.batchId);
  if (!linked.length) return new Map();
  const ids = [...new Set(linked.map((d) => d.batchId!))];
  const bs = rowsOf<{ id: string; no: string; kind: DictBatchKind; file_name: string }>(
    await q.execute(sql`select id, no, kind, file_name from intake.dict_batches where id = any(${uuids(ids)})`));
  const byId = new Map(bs.map((b) => [b.id, b]));
  const subs = await batchDocSubs(q, ids);
  const out = new Map<string, ApprovalBatchRefDto>();
  for (const d of linked) {
    const b = byId.get(d.batchId!);
    if (b) out.set(d.id, { id: b.id, no: b.no, part: Number(d.batchPart ?? 0), kind: b.kind, fileName: b.file_name, sub: subs.get(b.id) ?? { ...EMPTY_SUB } });
  }
  return out;
}
