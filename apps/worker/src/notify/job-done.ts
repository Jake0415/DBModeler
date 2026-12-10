// 긴 작업이 끝났다는 outbox 행(T-P3-702) — 작업 상태를 바꾸는 트랜잭션에서 부른다(설계 §13.5). 전달을 바로 깨운다(커밋될 때).
import { sql } from 'drizzle-orm';
import { writeOutbox, type DbTx } from '@neodb/db';
import { notifyOutbox, type JobDonePayload } from '@neodb/domain';
import { OUTBOX_WAKE_CHANNEL } from '../intake/wake.js';

export async function putJobDone(tx: DbTx, p: JobDonePayload): Promise<void> {
  const r = await writeOutbox(tx, notifyOutbox('job.done', p));
  if (r.written) await tx.execute(sql`select pg_notify(${OUTBOX_WAKE_CHANNEL}, '')`);
}
