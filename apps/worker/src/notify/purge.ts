// 알림 보관 정리(T-P3-702) — 30일(@neodb/domain NOTIFY_LIMITS.keepDays)이 지난 알림만 지운다(읽음과 상관없이). 설정 · 다른 표는 건드리지 않는다.
// 목록 · 개수는 정리 전에도 30일이 지난 것을 빼므로 늦게 돌아도 화면은 같다.
import { sql } from 'drizzle-orm';
import type { Db } from '@neodb/db';
import { NOTIFY_LIMITS } from '@neodb/domain';
import { defineJob, type JobDefinition } from '../jobs/registry.js';

export const NOTIFY_PURGE = 'notify.purge';
/** 하루 한 번(UTC 18:17 = 한국 새벽 3:17) */
export const NOTIFY_PURGE_CRON = '17 18 * * *';
const BATCH = 5000;

/** 지운 줄 수 — 한 번에 5천 줄씩(긴 잠금을 잡지 않게) */
export async function purgeNotifications(db: Db, o: { signal?: AbortSignal } = {}): Promise<number> {
  let n = 0;
  while (!o.signal?.aborted) {
    const r = await db.execute(sql`delete from notify.notifications where id in (
      select id from notify.notifications where created_at < now() - make_interval(days => ${NOTIFY_LIMITS.keepDays}) order by created_at limit ${BATCH})`);
    n += r.rowCount ?? 0;
    if ((r.rowCount ?? 0) < BATCH) break;
  }
  return n;
}

export function createNotifyPurgeJob(getDb: () => Db): JobDefinition<Record<string, never>> {
  return defineJob<Record<string, never>>({
    name: NOTIFY_PURGE, timeoutSec: 300, retry: { limit: 2, delaySec: 60, backoff: true }, cron: NOTIFY_PURGE_CRON,
    handler: async (_d, ctx) => { await purgeNotifications(getDb(), { signal: ctx.signal }); },
  });
}
