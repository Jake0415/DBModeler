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

  it('[ARCH-13.5] 처리기가 아직 없는 topic(auth.break_glass · org.admin_request)은 전달 표시 · 시도 소모 없이 그대로 두고, 처리기가 오면 그때 전달한다', async () => {
    for (const topic of ['auth.break_glass', 'org.admin_request'] as const) await appDb.db.transaction((tx) => writeOutbox(tx, { bizKey: `held:${topic}`, topic, payload: { k: topic } }));
    await dispatchOutbox(appPool, { handlers: {} });
    for (const topic of ['auth.break_glass', 'org.admin_request']) expect(await row(`held:${topic}`)).toMatchObject({ attempts: 0, delivered_at: null, failed_at: null, last_error: null });
    const got: string[] = [];
    await dispatchOutbox(appPool, { handlers: { 'auth.break_glass': async (e) => void got.push(e.bizKey) } });
    expect(got).toEqual(['held:auth.break_glass']);
    expect((await row('held:auth.break_glass')).delivered_at).toBeInstanceOf(Date);
    expect(await row('held:org.admin_request')).toMatchObject({ attempts: 0, delivered_at: null });
  });

  it('[F-338] 같은 업무 키를 두 번 쓰면 한 행만 남는다(두 번째 written: false)', async () => {
    const a = await put('dict.applied:D-338');
    const b = await put('dict.applied:D-338');
    expect([a.written, b.written]).toEqual([true, false]);
    expect((await appPool.query('SELECT count(*)::int AS n FROM outbox.events WHERE biz_key = $1', ['dict.applied:D-338'])).rows[0]).toEqual({ n: 1 });
  });

  it('[F-338] 처리기 부수 효과가 성공한 뒤 묶음 COMMIT이 실패하면 같은 biz_key로 다시 불린다 — 멱등 처리기의 결과는 한 번과 같다', async () => {
    const effects = new Map<string, number>();
    let calls = 0;
    // 멱등 처리기(계약 예시) — biz_key로 이미 한 일인지 가린다
    const idem: OutboxHandlers = { 'appr.notify': async (e) => { calls += 1; if (!effects.has(e.bizKey)) effects.set(e.bizKey, e.attempt); } };
    await dispatchOutbox(appPool, { handlers: {} }); // 앞 시험이 남긴 행 비우기
    await put('appr:D-338:1:notify');
    // COMMIT 한 번 실패를 흉내 내는 풀 — 실제로는 ROLLBACK(전달 표시가 사라진다)
    let failCommit = true;
    const flaky = {
      connect: async () => {
        const c = await appPool.connect();
        const q = c.query.bind(c) as (...a: unknown[]) => Promise<unknown>;
        (c as unknown as { query: (...a: unknown[]) => Promise<unknown> }).query = async (...a: unknown[]) => {
          if (a[0] === 'COMMIT' && failCommit) { failCommit = false; await q('ROLLBACK'); throw new Error('연결 끊김(시험)'); }
          return q(...a);
        };
        return c;
      },
    } as unknown as pg.Pool;
    await expect(dispatchOutbox(flaky, { handlers: idem })).rejects.toThrow(/연결 끊김/);
    expect(await row('appr:D-338:1:notify')).toMatchObject({ delivered_at: null, attempts: 0 });
    expect(await dispatchOutbox(appPool, { handlers: idem })).toEqual({ delivered: 1, retried: 0, failed: 0 });
    expect(calls).toBe(2);
    expect([...effects.entries()]).toEqual([['appr:D-338:1:notify', 1]]);
    expect((await row('appr:D-338:1:notify')).delivered_at).toBeInstanceOf(Date);
  });

  it('[ARCH-13.5] 설치가 outbox.dispatch 1분 예약을 등록(다시 설치해도 예약 하나) — 런타임(neodb_app)이 보내기 없이 예약으로 전달 표시', async () => {
    const registry = createRegistry([createOutboxDispatchJob(() => appPool, handlers)]);
    const first = await installWorkerSchema({ ownerUrl: rpg.uri('neodb_owner'), appRole: 'neodb_app', registry, log });
    await installWorkerSchema({ ownerUrl: rpg.uri('neodb_owner'), appRole: 'neodb_app', registry, log });
    expect(first.scheduled).toEqual([OUTBOX_DISPATCH]);
    expect((await appPool.query("SELECT name, cron, timezone FROM pgboss.schedule WHERE name = 'outbox.dispatch'")).rows).toEqual([{ name: OUTBOX_DISPATCH, cron: '* * * * *', timezone: 'UTC' }]);
    // 앱 계정은 예약을 새로 넣지 못한다(설치 몫 — F-299 근거 표)
    await expect(appPool.query("INSERT INTO pgboss.schedule (name, key, cron, timezone) VALUES ('outbox.dispatch', 'x', '* * * * *', 'UTC')")).rejects.toThrow(/permission denied/);
    const before = lines.length;
    await put('appr:D-CRON:1:notify');
    const w = createWorker({ config: { databaseUrl: rpg.uri('neodb_app'), concurrency: 1, healthPort: 0, shutdownTimeoutSec: 5 }, registry, log, pollingIntervalSec: 0.5 });
    await w.start();
    try {
      await until(async () => (await row('appr:D-CRON:1:notify')).delivered_at !== null, 150_000);
    } finally {
      await w.stop('시험 끝');
    }
    expect(seen).toContain('appr:D-CRON:1:notify');
    expect(lines.slice(before).some((l) => /permission denied/i.test(l))).toBe(false);
  }, 180_000);
});
