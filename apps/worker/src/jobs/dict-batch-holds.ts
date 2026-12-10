// 사전 엑셀 일괄 보류 해제(T-P3-102 — 07 E2 ‘앞선 신청이 끝나면 보류 행 다시 검증’). outbox appr.notify(payload docId)를 판정 훑기와 함께 받아:
//  ① 문서가 결재 중(da · biz · final)이면 아무것도 하지 않는다(아직 기다림).
//  ② 끝난 문서(반영 · 반려 · 회수 등)를 wait_doc으로 기다리는 보류(dict_batch_holds — released_at 없음, 부분 색인 dict_batch_holds_doc_idx)를 찾는다.
//  ③ 묶음마다 판정 문맥을 새로 읽고(지금 사전 · 결재 중) 그 행만 rules classifyDictRow로 다시 판정 — 행 칸 갱신.
//     보류가 아니게 되면 released_at, 여전히 보류면 새 이유 · 기다리는 문서로 바꾼다. 묶음 counts를 다시 센다(숫자 단일 출처 — 07 R2).
// 멱등: 같은 행이 다시 와도 이미 풀린 보류는 다시 보지 않는다. 알림 보내기는 알림 계약 뒤(followups).
import { sql } from 'drizzle-orm';
import type { Db } from '@neodb/db';
import { APPR_REVIEW_STEPS, DICT_ROW_FIELDS } from '@neodb/domain';
import { classifyDictRow, type DictBatchKindR, type DictRowStateR, type DictRowValuesR } from '@neodb/rules';
import type { OutboxHandler } from './outbox.js';
import { loadDictBatchEnv } from './dict-batch-ctx.js';
import { pairWithIndex } from './dict-batch-judge.js';

const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];
const colOf = (f: string) => (f === 'desc' ? 'descr' : f);
const HELD = new Set<DictRowStateR>(['waitDiff', 'pre']);

export interface ReleaseResult { batches: number; rejudged: number; released: number }

/** 문서 하나가 끝났을 때 그 문서를 기다리던 보류 행 다시 판정 */
export async function releaseHoldsForDoc(db: Db, docId: string): Promise<ReleaseResult> {
  const out: ReleaseResult = { batches: 0, rejudged: 0, released: 0 };
  const [d] = rowsOf<{ step: string }>(await db.execute(sql`select step from appr.documents where id = ${docId}`));
  if (!d || (APPR_REVIEW_STEPS as readonly string[]).includes(d.step)) return out;
  const held = rowsOf<{ batch_id: string }>(await db.execute(sql`select distinct batch_id from intake.dict_batch_holds where wait_doc = ${docId} and released_at is null order by batch_id`));
  for (const { batch_id: batchId } of held) {
    const [b] = rowsOf<{ kind: DictBatchKindR; by: string; baseline_id: string | null; status: string }>(
      await db.execute(sql`select kind, by, baseline_id, status from intake.dict_batches where id = ${batchId}`));
    if (!b || b.status === 'discarded') continue;
    const env = await loadDictBatchEnv(db, { batchId, kind: b.kind, by: b.by, baselineId: b.baseline_id });
    const baseOf = new Map((env.ctx.baseline ?? []).map((x) => [x.itemId, x] as const));
    await db.transaction(async (tx) => {
      await tx.execute(sql`select id from intake.dict_batches where id = ${batchId} for update`);
      const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`select r.* from intake.dict_batch_rows r join intake.dict_batch_holds h on h.batch_id = r.batch_id and h.n = r.n
        where h.batch_id = ${batchId} and h.wait_doc = ${docId} and h.released_at is null order by r.n`));
      for (const r of rows) {
        const values: DictRowValuesR = {};
        for (const f of DICT_ROW_FIELDS) if (r[colOf(f)] != null) (values as Record<string, string>)[f] = String(r[colOf(f)]);
        const itemId = (r.item_id as string | null) ?? null;
        const itemVer = r.item_ver == null ? null : Number(r.item_ver);
        const e = pairWithIndex(env.index, b.kind, itemId, values);
        const cur = e ? env.cur.get(e.id) ?? null : null;
        const bl = itemId ? baseOf.get(itemId) : undefined;
        const j = classifyDictRow({
          kind: b.kind, n: Number(r.n), r: r.r == null ? null : Number(r.r), values, itemId, itemVer, cur, base: bl && bl.ver === itemVer ? bl.values : null,
          choice: (r.choice as 'keep' | 'file' | 'unuse' | null) ?? null, pick: r.pick == null ? null : Number(r.pick),
        }, { ...env.ctx, dict: env.index.rowDict(b.kind, values, cur?.id ?? null) });
        out.rejudged += 1;
        await tx.execute(sql`update intake.dict_batch_rows set st = ${j.st}, rule = ${j.rule}, bad = ${j.bad}, why = ${j.why}, doc = ${j.doc}, warn = ${j.warn}, word = ${j.word},
          old = ${j.old ? JSON.stringify(j.old) : null}::jsonb, three = ${j.three ? JSON.stringify(j.three) : null}::jsonb, cands = ${j.cands ? JSON.stringify(j.cands) : null}::jsonb,
          probs = ${j.probs ? JSON.stringify(j.probs) : null}::jsonb, abbr = ${j.values.abbr ?? null}, name = ${j.values.name ?? null}
          where batch_id = ${batchId} and n = ${j.n}`);
        if (HELD.has(j.st) && (j.st === 'pre' ? j.word : j.waitDoc)) {
          await tx.execute(sql`update intake.dict_batch_holds set reason = ${j.st}, wait_doc = ${j.waitDoc}, wait_word = ${j.st === 'pre' ? j.word : null}
            where batch_id = ${batchId} and n = ${j.n}`);
        } else {
          out.released += 1;
          await tx.execute(sql`update intake.dict_batch_holds set released_at = now() where batch_id = ${batchId} and n = ${j.n}`);
        }
      }
      const cnt = rowsOf<{ st: DictRowStateR; c: string }>(await tx.execute(sql`select st, count(*)::text as c from intake.dict_batch_rows where batch_id = ${batchId} group by st`));
      const counts = Object.fromEntries((['new', 'chg', 'same', 'waitSame', 'waitDiff', 'conflict', 'pick', 'pre', 'err', 'missing'] as DictRowStateR[]).map((s) => [s, 0]));
      for (const c of cnt) counts[c.st] = Number(c.c);
      await tx.execute(sql`update intake.dict_batches set counts = ${JSON.stringify(counts)}::jsonb, rev = rev + 1, updated_at = now() where id = ${batchId}`);
    });
    out.batches += 1;
  }
  return out;
}

/** outbox appr.notify(payload docId) → 보류 해제 */
export function createDictHoldHandler(getDb: () => Db): OutboxHandler {
  return async (e) => {
    const docId = String((e.payload as { docId?: unknown }).docId ?? '');
    if (!docId) return;
    await releaseHoldsForDoc(getDb(), docId);
  };
}
