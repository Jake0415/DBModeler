// outbox 쓰기 + worker 깨우기(T-P3-704) — 업무 트랜잭션 안에서만 부른다. 되돌려지면 행도 깨우기도 나가지 않는다(apps/api common/outbox.ts와 같은 일).
import { sql } from 'drizzle-orm';
import { writeOutbox, type DbTx, type OutboxWriteInput } from '@neodb/db';

/** worker가 LISTEN하는 채널(apps/worker intake/wake.ts와 같은 문자열) */
export const OUTBOX_WAKE_CHANNEL = 'neodb_outbox_wake';

export async function putOutbox(tx: DbTx, e: OutboxWriteInput): Promise<void> {
  const r = await writeOutbox(tx, e);
  if (r.written) await tx.execute(sql`select pg_notify(${OUTBOX_WAKE_CHANNEL}, '')`);
}
