// 통합(T4) — T-P2-201 outbox 전달(설계 §13.5): 업무 트랜잭션이 쓴 outbox.events 행을 worker(outbox.dispatch, 앱 계정 neodb_app)가
// topic별 처리기로 넘기고 전달 표시 · 실패하면 시도 수 · 마지막 오류 · 다음 시도 시각 · 상한을 넘으면 실패 목록(failed_at).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createDb, writeOutbox } from '@neodb/db';
import { startRolePg, type RolePg } from '../../../api/test/integration/pg.js';
import { createRegistry } from '../../src/jobs/registry.js';
import { createOutboxDispatchJob, dispatchOutbox, OUTBOX_DISPATCH, type OutboxHandlers } from '../../src/jobs/outbox.js';
import { installWorkerSchema } from '../../src/install.js';
import { createWorker } from '../../src/runtime.js';
import { createLogger } from '../../src/log.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
let rpg: RolePg;
let appPool: pg.Pool;
let appDb: ReturnType<typeof createDb>;
const lines: string[] = [];
const log = createLogger({ write: (s: string) => { lines.push(s); return true; } });

const seen: string[] = [];
let failNotify = false;
const handlers: OutboxHandlers = {
  'appr.notify': async (e) => {
    if (failNotify) throw new Error(`알림 실패 ${e.bizKey}`);
    seen.push(e.bizKey);
  },
};

const until = async (cond: () => boolean | Promise<boolean>, ms = 20_000) => {
  const end = Date.now() + ms;
  while (!(await cond())) {
    if (Date.now() > end) throw new Error('기다리던 조건이 시간 안에 오지 않았습니다');
    await new Promise((r) => setTimeout(r, 100));
  }
};
type Row = { biz_key: string; delivered_at: Date | null; attempts: number; last_error: string | null; failed_at: Date | null; available_at: Date };
const row = async (k: string) => (await appPool.query<Row>('SELECT biz_key, delivered_at, attempts, last_error, failed_at, available_at FROM outbox.events WHERE biz_key = $1', [k])).rows[0]!;
const put = (bizKey: string, topic: 'appr.notify' | 'dict.applied' = 'appr.notify') => appDb.db.transaction((tx) => writeOutbox(tx, { bizKey, topic, payload: { k: bizKey } }));

beforeAll(async () => {
  rpg = await startRolePg();
  const owner = createDb(rpg.uri('neodb_owner'), 2);
  await migrate(owner.db, { migrationsFolder: `${root}packages/db/migrations` });
  await owner.pool.end();
  appPool = new pg.Pool({ connectionString: rpg.uri('neodb_app'), max: 3 });
  appDb = createDb(rpg.uri('neodb_app'), 2);
});
afterAll(async () => {
  await appPool?.end();
  await appDb?.pool.end();
  await rpg?.container.stop();
});

describe('outbox 전달', () => {
  it('[ARCH-13.5] 런타임(neodb_app)이 outbox.dispatch를 실행하면 처리기에 넘기고 전달 표시 · 처리기 없는 topic(W1)도 전달 표시만', async () => {
    const job = createOutboxDispatchJob(() => appPool, handlers);
    const registry = createRegistry([job]);
    await installWorkerSchema({ ownerUrl: rpg.uri('neodb_owner'), appRole: 'neodb_app', registry, log });
    await put('appr:D-1:2:notify');
    await put('dict:apply:D-1', 'dict.applied');
    const w = createWorker({ config: { databaseUrl: rpg.uri('neodb_app'), concurrency: 1, healthPort: 0, shutdownTimeoutSec: 5 }, registry, log, pollingIntervalSec: 0.5 });
    await w.start();
    try {
      const id = await w.send(OUTBOX_DISPATCH, {});
      await until(async () => (await w.findJob(OUTBOX_DISPATCH, id!))?.state === 'completed');
    } finally {
      await w.stop('시험 끝');
    }
    expect(seen).toEqual(['appr:D-1:2:notify']);
    expect(await row('appr:D-1:2:notify')).toMatchObject({ attempts: 1, last_error: null, failed_at: null });
    expect((await row('appr:D-1:2:notify')).delivered_at).toBeInstanceOf(Date);
    expect((await row('dict:apply:D-1')).delivered_at).toBeInstanceOf(Date); // 처리기 없음 = 표시만
    expect(lines.some((l) => /permission denied/i.test(l))).toBe(false);
  });

  it('[ARCH-13.5] 처리기가 실패하면 시도 수 · 마지막 오류 · 다음 시도 시각(30초 뒤)을 남기고, 상한(5회)을 넘으면 실패 목록 — 전달된 행은 다시 보내지 않는다', async () => {
    failNotify = true;
    await put('appr:D-2:1:notify');
    const first = await dispatchOutbox(appPool, { handlers });
    expect(first).toEqual({ delivered: 0, retried: 1, failed: 0 });
    const r1 = await row('appr:D-2:1:notify');
    expect(r1).toMatchObject({ attempts: 1, delivered_at: null, failed_at: null });
    expect(r1.last_error).toMatch(/알림 실패 appr:D-2:1:notify/);
    expect(r1.available_at.getTime() - Date.now()).toBeGreaterThan(20_000);
    // 다음 시도 시각 전에는 다시 가져가지 않는다
    expect(await dispatchOutbox(appPool, { handlers })).toEqual({ delivered: 0, retried: 0, failed: 0 });
    // 시각을 당겨 상한까지 — 다섯 번째 실패에서 실패 목록
    for (let i = 2; i <= 5; i++) {
      await appPool.query("UPDATE outbox.events SET available_at = now() - interval '1 second' WHERE biz_key = $1", ['appr:D-2:1:notify']);
      await dispatchOutbox(appPool, { handlers });
    }
    const r5 = await row('appr:D-2:1:notify');
    expect(r5.attempts).toBe(5);
    expect(r5.failed_at).toBeInstanceOf(Date);
    expect(r5.delivered_at).toBeNull();
    await appPool.query("UPDATE outbox.events SET available_at = now() - interval '1 second' WHERE biz_key = $1", ['appr:D-2:1:notify']);
    expect(await dispatchOutbox(appPool, { handlers })).toEqual({ delivered: 0, retried: 0, failed: 0 }); // 실패 목록 행은 멈춘다
    // 실패에서 되살아나면(처리기 고침) 다음 전달에서 표시 — 전달된 행은 다시 처리하지 않는다
    failNotify = false;
    await put('appr:D-3:1:notify');
    expect(await dispatchOutbox(appPool, { handlers })).toEqual({ delivered: 1, retried: 0, failed: 0 });
    expect(await dispatchOutbox(appPool, { handlers })).toEqual({ delivered: 0, retried: 0, failed: 0 });
    expect(seen.filter((k) => k === 'appr:D-3:1:notify')).toHaveLength(1);
  });

  it('[ARCH-13.5] 두 전달이 겹쳐도 한 행은 한 번만 처리한다(FOR UPDATE SKIP LOCKED)', async () => {
    let calls = 0;
    const slow: OutboxHandlers = { 'appr.notify': async () => { calls += 1; await new Promise((r) => setTimeout(r, 300)); } };
    await put('appr:D-4:1:notify');
    const [a, b] = await Promise.all([dispatchOutbox(appPool, { handlers: slow }), dispatchOutbox(appPool, { handlers: slow })]);
    expect(a.delivered + b.delivered).toBe(1);
    expect(calls).toBe(1);
  });
});
