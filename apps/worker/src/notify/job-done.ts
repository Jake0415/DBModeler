// 긴 작업이 끝났다는 outbox 행(T-P3-702) — 작업 상태를 바꾸는 트랜잭션에서 부른다(설계 §13.5). 전달을 바로 깨운다(커밋될 때).
import { sql } from 'drizzle-orm';
import { writeOutbox, type DbTx } from '@neodb/db';
import { notifyOutbox, parseNotifyPayload, type JobDonePayload } from '@neodb/domain';
import { OUTBOX_WAKE_CHANNEL } from '../intake/wake.js';

/** 본문을 받는 쪽과 같은 파서로 먼저 본다 — 틀리면 던진다(그대로 쓰면 작업은 끝나고 알림만 조용히 사라진다). 던지면 부른 트랜잭션(작업 마감)도 되돌아간다 */
export async function putJobDone(tx: DbTx, p: JobDonePayload): Promise<void> {
  if (!parseNotifyPayload('job.done', p)) throw new Error(`job.done 본문 모양이 틀립니다(${p.job} ${p.id})`);
  const r = await writeOutbox(tx, notifyOutbox('job.done', p));
  if (r.written) await tx.execute(sql`select pg_notify(${OUTBOX_WAKE_CHANNEL}, '')`);
}
