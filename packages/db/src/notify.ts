import { inArray, sql } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import { users } from './schema.js';
import { NOTIFY_CHANNEL_DB, notifications } from './schema-notify.js';

/** @neodb/rules NotifyRow와 같은 모양 */
export type NotificationInsert = Omit<typeof notifications.$inferInsert, 'id' | 'createdAt' | 'readAt' | 'body' | 'docId' | 'areaId' | 'systemCode'> & {
  body: string;
  docId: string | null;
  areaId: string | null;
  systemCode: string | null;
};

/**
 * 알림 행 쓰기(T-P3-701) — 같은 사람 · 같은 업무 키가 이미 있으면 건너뛴다(outbox는 적어도 한 번 전달 — 멱등).
 * 그 사이 지워진 계정의 행도 건너뛴다(한 사람 때문에 묶음 전체가 실패하지 않게 — 사용자 행을 FOR KEY SHARE로 잡아 넣는 동안 지워지지 않는다).
 * 새로 들어간 행마다 pg_notify(neodb_notify, { userId, id }) — 트랜잭션이 커밋될 때만 나간다. 돌려주는 값 = 새로 들어간 행.
 */
export async function writeNotifications(tx: DbTx, rows: readonly NotificationInsert[]): Promise<Array<{ id: string; userId: string }>> {
  if (rows.length === 0) return [];
  const alive = new Set((await tx.select({ id: users.id }).from(users).where(inArray(users.id, [...new Set(rows.map((r) => r.userId))])).orderBy(users.id).for('key share')).map((u) => u.id));
  const ok = rows.filter((r) => alive.has(r.userId));
  if (ok.length === 0) return [];
  const added = (
    await tx.insert(notifications).values(ok).onConflictDoNothing({ target: [notifications.userId, notifications.eventKey] }).returning({ id: notifications.id, userId: notifications.userId })
  ).map((r) => ({ id: String(r.id), userId: r.userId }));
  for (const r of added) await tx.execute(sql`select pg_notify(${NOTIFY_CHANNEL_DB}, ${JSON.stringify({ userId: r.userId, id: r.id })})`);
  return added;
}
