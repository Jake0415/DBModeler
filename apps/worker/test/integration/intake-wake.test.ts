// 통합(T4) — T-P2-302 · D-038 ④: outbox 즉시 깨우기. api가 outbox를 넣는 트랜잭션에서 pg_notify(neodb_outbox_wake)를 보내면
// worker LISTEN이 받아 전달 작업을 바로 넣는다(1분 cron은 안전망). 런타임은 시작 뒤 등록표 bind, 종료 때 unbind를 부른다.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createDb } from '@neodb/db';
import { startRolePg, type RolePg } from '../../../api/test/integration/pg.js';
import { OUTBOX_WAKE_CHANNEL, startOutboxWake } from '../../src/intake/wake.js';
import { createRegistry, defineJob, type JobSender } from '../../src/jobs/registry.js';
import { installWorkerSchema } from '../../src/install.js';
import { createWorker } from '../../src/runtime.js';
import { createLogger } from '../../src/log.js';
import { loadWorkerConfig } from '../../src/config.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
let rpg: RolePg;
let appPool: pg.Pool;
const log = createLogger({ write: () => true });
const until = async (cond: () => boolean, ms = 15_000) => {
  const end = Date.now() + ms;
  while (!cond()) { if (Date.now() > end) throw new Error('기다리던 조건이 시간 안에 오지 않았습니다'); await new Promise((r) => setTimeout(r, 50)); }
};

beforeAll(async () => {
  rpg = await startRolePg();
  const owner = createDb(rpg.uri('neodb_owner'), 2);
  await migrate(owner.db, { migrationsFolder: `${root}packages/db/migrations` });
  await owner.pool.end();
  appPool = new pg.Pool({ connectionString: rpg.uri('neodb_app'), max: 2 });
});
afterAll(async () => { await appPool?.end(); await rpg?.container.stop(); });

describe('outbox 즉시 깨우기', () => {
  it('[RV-R02] 커밋된 pg_notify를 LISTEN(앱 계정)이 받아 깨운다 — 가까운 알림은 한 번으로 묶고, 롤백된 알림은 오지 않는다', async () => {
    let woke = 0;
    const w = startOutboxWake({ url: rpg.uri('neodb_app'), onWake: () => { woke++; }, debounceMs: 50 });
    await until(() => woke >= 1); // 붙자마자 한 번(끊긴 동안 쌓인 행)
    const base = woke;
    const c = await appPool.connect();
    try {
      await c.query('BEGIN'); await c.query(`SELECT pg_notify('${OUTBOX_WAKE_CHANNEL}', 'x')`); await c.query('ROLLBACK');
      await new Promise((r) => setTimeout(r, 300));
      expect(woke).toBe(base);
      await c.query('BEGIN'); await c.query(`SELECT pg_notify('${OUTBOX_WAKE_CHANNEL}', 'a')`); await c.query(`SELECT pg_notify('${OUTBOX_WAKE_CHANNEL}', 'b')`); await c.query('COMMIT');
      await until(() => woke === base + 1);
      await new Promise((r) => setTimeout(r, 200));
      expect(woke).toBe(base + 1);
    } finally { c.release(); await w.stop(); }
  });

  it('[RV-R02] 런타임 — 작업을 연결한 뒤 bind(시작된 boss로 보내기), 정상 종료 때 unbind', async () => {
    const calls: string[] = [];
    let sender: JobSender | undefined;
    const job = defineJob<{ n: number }>({ name: 'intake.wake_probe', timeoutSec: 30, retry: { limit: 0, delaySec: 0, backoff: false }, handler: async () => { calls.push('ran'); } });
    const registry = createRegistry([job as never], { bind: (s) => { calls.push('bind'); sender = s; }, unbind: () => { calls.push('unbind'); } });
    await installWorkerSchema({ ownerUrl: rpg.uri('neodb_owner'), appRole: 'neodb_app', registry, log });
    const config = loadWorkerConfig({ DATABASE_URL: rpg.uri('neodb_app'), WORKER_HEALTH_PORT: '0' } as never);
    const w = createWorker({ config, registry, log, pollingIntervalSec: 0.5 });
    await w.start();
    expect(calls).toEqual(['bind']);
    await sender!.send('intake.wake_probe', { n: 1 }, {});
    await until(() => calls.includes('ran'));
    await w.stop('시험');
    expect(calls).toEqual(['bind', 'ran', 'unbind']);
  });
});
