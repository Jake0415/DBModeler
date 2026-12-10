import { sql } from 'drizzle-orm';
import { writeOutbox, type DbTx, type OutboxWriteInput } from '@neodb/db';

/** worker가 LISTEN하는 outbox 깨우기 채널(D-038 ④ — apps/worker intake/wake.ts와 같은 문자열) */
export const OUTBOX_WAKE_CHANNEL = 'neodb_outbox_wake';

/**
 * outbox 행 쓰기 + 전달 깨우기(T-P3-702) — 업무 트랜잭션에서 부른다. 알림은 커밋될 때만 나간다(되돌려지면 행도 깨우기도 없다).
 * 깨우지 않으면 worker의 1분 예약까지 알림이 늦는다.
 */
export async function putOutbox(tx: DbTx, e: OutboxWriteInput): Promise<void> {
  const r = await writeOutbox(tx, e);
  if (r.written) await tx.execute(sql`select pg_notify(${OUTBOX_WAKE_CHANNEL}, '')`);
}
