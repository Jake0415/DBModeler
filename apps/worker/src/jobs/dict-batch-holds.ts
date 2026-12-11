// 사전 엑셀 일괄 보류 해제(T-P3-102 — 07 E2 ‘앞선 신청이 끝나면 보류 행 다시 검증’). outbox appr.notify(payload docId)를 판정 훑기와 함께 받아:
//  ① 문서가 결재 중(da · biz · final)이면 아무것도 하지 않는다(아직 기다림).
//  ② 끝난 문서(반영 · 반려 · 회수 등)를 wait_doc으로 기다리는 보류(dict_batch_holds — released_at 없음, 부분 색인 dict_batch_holds_doc_idx)를 찾는다.
//  ③ 작성 중(ready)인 묶음마다 판정 문맥을 새로 읽고(지금 사전 · 결재 중) 그 행만 rules classifyDictRow로 다시 판정 — 행 칸 갱신.
//     보류가 아니게 되면 released_at, 여전히 보류면 새 이유 · 기다리는 문서로 바꾼다. 묶음 counts를 다시 센다(숫자 단일 출처 — 07 R2).
// 멱등: 같은 행이 다시 와도 이미 풀린 보류는 다시 보지 않는다. 알림 보내기는 알림 계약 뒤(followups).
import { sql } from 'drizzle-orm';
import { writeOutbox, type Db } from '@neodb/db';
import { APPR_REVIEW_STEPS, DICT_ROW_FIELDS } from '@neodb/domain';
import { classifyDictRow, packThree, type DictBatchKindR, type DictRowStateR } from '@neodb/rules';
import { OUTBOX_WAKE_CHANNEL } from '../intake/wake.js';
import type { OutboxHandler } from './outbox.js';
import { loadDictBatchEnvSnapshot } from './dict-batch-ctx.js';
import { colOf, rowDictFor, storedRowInput } from './dict-batch-judge.js';

const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];
const HELD = new Set<DictRowStateR>(['waitDiff', 'pre']);

export interface ReleaseResult { batches: number; rejudged: number; released: number }

/** 문서 하나가 끝났을 때 그 문서를 기다리던 보류 행 다시 판정 */
export async function releaseHoldsForDoc(db: Db, docId: string): Promise<ReleaseResult> {
  const out: ReleaseResult = { batches: 0, rejudged: 0, released: 0 };
  const [d] = rowsOf<{ step: string }>(await db.execute(sql`select step from appr.documents where id = ${docId}`));
  if (!d || (APPR_REVIEW_STEPS as readonly string[]).includes(d.step)) return out;
  const held = rowsOf<{ batch_id: string }>(await db.execute(sql`select distinct batch_id from intake.dict_batch_holds where wait_doc = ${docId} and released_at is null order by batch_id`));
  for (const { batch_id: batchId } of held) {
    for (let attempt = 0; attempt < RECHECK_TRIES; attempt++) {
      const r = await releaseBatch(db, docId, batchId, out);
      if (r !== 'again') { if (r === 'done') out.batches += 1; break; }
    }
  }
  return out;
}

/** 묶음 회차가 문맥을 읽은 뒤 바뀌면 다시 읽는 횟수 — 넘으면 건너뛴다(다음 다시 검증 마감 · 알림이 잡는다) */
const RECHECK_TRIES = 3;
type BatchRound = { status: string; fix_rev: number; baseline_id: string | null; check_ver: number };
/** 작성 중(ready) 묶음만 다시 판정한다 — 신청이 끝난 묶음의 행 · 집계 · 보류는 이력이고, 보류는 사람이 [보류 행 다시 검증]으로 새 묶음에 옮길 때까지 남는다(T-P3-111) */
const busy = (s: string | undefined) => s !== 'ready';

/**
 * 묶음 하나의 보류 행 다시 판정. 잠금 순서는 묶음 → 행(TP3102-R1-02): 묶음을 FOR UPDATE로 잠근 뒤 상태 · 회차(fix_rev · 기준본)를 다시 보고,
 * 그 사이 다시 검증이 시작됐으면(reading) 행을 건드리지 않고 빠진다 — 검증 트랜잭션이 쥔 행 잠금을 기다리며 검증의 진행률 쓰기를 막지 않게.
 * 마감이 보류를 새로 쓰고 끝난 문서를 다시 확인한다(releaseFinishedWaits). 회차가 바뀌었으면(검증이 그 사이 끝남) 문맥을 다시 읽는다('again').
 */
async function releaseBatch(db: Db, docId: string, batchId: string, out: ReleaseResult): Promise<'done' | 'skip' | 'again'> {
  const [b] = rowsOf<{ kind: DictBatchKindR; by: string; baseline_id: string | null; status: string; fix_rev: number; check_ver: number }>(
    await db.execute(sql`select kind, by, baseline_id, status, fix_rev, check_ver from intake.dict_batches where id = ${batchId}`));
  if (!b || busy(b.status)) return 'skip';
  const env = await loadDictBatchEnvSnapshot(db, { batchId, kind: b.kind, by: b.by, baselineId: b.baseline_id });
  const baseOf = new Map((env.ctx.baseline ?? []).map((x) => [x.itemId, x] as const));
  return db.transaction(async (tx) => {
      const [now] = rowsOf<BatchRound>(await tx.execute(sql`select status, fix_rev, baseline_id, check_ver from intake.dict_batches where id = ${batchId} for update`));
      if (!now || busy(now.status)) return 'skip' as const;
      if (Number(now.fix_rev) !== Number(b.fix_rev) || now.baseline_id !== b.baseline_id || Number(now.check_ver) !== Number(b.check_ver)) return 'again' as const;
      if (env.checkVer !== Number(now.check_ver)) {
        // 검증한 뒤 검수 기준이 바뀌었다(T-P3-302 수정 1 · 04) — 보류 행만 새 판으로 판정하지 않고 묶음 전체를 다시 검증한다(api revalidate와 같은 쓰기). 보류는 검증 마감이 새로 쓴다
        const [r] = rowsOf<{ rev: string }>(await tx.execute(sql`update intake.dict_batches set status = 'reading', rows_done = 0, error_code = null, error_msg = null, rev = rev + 1, updated_at = now() where id = ${batchId} returning rev`));
        await writeOutbox(tx, { bizKey: `dictbatch:${batchId}:read:${r!.rev}`, topic: 'intake.read', payload: { dictBatchId: batchId } });
        await tx.execute(sql`select pg_notify(${OUTBOX_WAKE_CHANNEL}, ${batchId})`);
        return 'skip' as const;
      }
      const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`select r.* from intake.dict_batch_rows r join intake.dict_batch_holds h on h.batch_id = r.batch_id and h.n = r.n
        where h.batch_id = ${batchId} and h.wait_doc = ${docId} and h.released_at is null order by r.n`));
      for (const r of rows) {
        const input = storedRowInput(b.kind, r, env, baseOf);
        const j = classifyDictRow(input, { ...env.ctx, dict: rowDictFor(env.index, input) });
        const three = packThree(j);
        const vals = j.values as Record<string, string | undefined>;
        // 판정 뒤 값(약어 · 병합 값)을 모두 — 병합 기록(three)과 값 칸이 어긋나지 않게(TP3111-01)
        const cols = sql.join(DICT_ROW_FIELDS.map((f) => sql`${sql.raw(colOf(f))} = ${vals[f] ?? null}`), sql`, `);
        out.rejudged += 1;
        await tx.execute(sql`update intake.dict_batch_rows set st = ${j.st}, rule = ${j.rule}, bad = ${j.bad}, why = ${j.why}, doc = ${j.doc}, warn = ${j.warn}, word = ${j.word},
          old = ${j.old ? JSON.stringify(j.old) : null}::jsonb, three = ${three ? JSON.stringify(three) : null}::jsonb, cands = ${j.cands ? JSON.stringify(j.cands) : null}::jsonb,
          probs = ${j.probs ? JSON.stringify(j.probs) : null}::jsonb, ${cols}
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
      return 'done' as const;
  });
}

/**
 * 마감 직후(TP3102-06) — 이 묶음 보류가 기다리는 문서 중 이미 끝난 것은 바로 다시 판정한다.
 * 결재 종료 알림이 보류 저장보다 먼저 처리되면(그때는 보류가 없어 아무것도 못 함) 행이 계속 대기하지 않게. 마감 커밋 뒤에 보므로 그 뒤에 끝나는 문서는 알림이 잡는다.
 */
export async function releaseFinishedWaits(db: Db, batchId: string): Promise<ReleaseResult> {
  const out: ReleaseResult = { batches: 0, rejudged: 0, released: 0 };
  const docs = rowsOf<{ id: string }>(await db.execute(sql`select distinct d.id from intake.dict_batch_holds h join appr.documents d on d.id = h.wait_doc
    where h.batch_id = ${batchId} and h.released_at is null and not (d.step = any(array[${sql.join(APPR_REVIEW_STEPS.map((x) => sql`${x}`), sql`, `)}]::text[])) order by d.id`));
  for (const d of docs) {
    const r = await releaseHoldsForDoc(db, d.id);
    out.batches += r.batches; out.rejudged += r.rejudged; out.released += r.released;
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
