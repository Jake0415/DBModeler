// 통합(T4) — T-P1-17 초기화 SQL로 역할을 만든 Postgres 컨테이너 + packages/db 마이그레이션(소유 계정).
// 설치 명령(소유 계정) → 런타임(neodb_app, DDL 없음) → 작업 실행 · 재시도 · 실패 목록 · 업무 키 중복 억제 · 상태 확인 · 정상 종료.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createDb } from '@neodb/db';
import { startRolePg, type RolePg } from '../../../api/test/integration/pg.js';
import { createRegistry, defineJob } from '../../src/jobs/registry.js';
import { installWorkerSchema, RUNTIME_TABLE_PRIVILEGES } from '../../src/install.js';
import { createWorker, WorkerStartError, type Worker } from '../../src/runtime.js';
import { createLogger } from '../../src/log.js';
import { PgBoss } from 'pg-boss';
import { runtimeBossOptions } from '../../src/boss.js';
import { EventEmitter } from 'node:events';
import { runInstall, runWorker } from '../../src/cli.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
let rpg: RolePg;
const lines: string[] = [];
const log = createLogger({ write: (s: string) => { lines.push(s); return true; } });
const records = () => lines.map((l) => JSON.parse(l) as { level: string; msg: string; err?: string });

const until = async (cond: () => boolean | Promise<boolean>, ms = 20_000) => {
  const end = Date.now() + ms;
  while (!(await cond())) {
    if (Date.now() > end) throw new Error('기다리던 조건이 시간 안에 오지 않았습니다');
    await new Promise((r) => setTimeout(r, 100));
  }
};

// 시험용 등록표 — 제품 등록표(src/jobs/index.ts)와 따로 주입
const runs: Record<string, number> = { ok: 0, fail: 0, keyed: 0 };
let releaseKeyed!: () => void;
const keyedGate = new Promise<void>((r) => { releaseKeyed = r; });
let slowStarted = false;
let slowFinished = false;
let releaseSlow!: () => void;
const slowGate = new Promise<void>((r) => { releaseSlow = r; });
const okJob = defineJob<{ n: number }>({ name: 'test.ok', timeoutSec: 30, handler: async () => { runs.ok! += 1; } });
const failJob = defineJob({ name: 'test.fail', timeoutSec: 30, retry: { limit: 1, delaySec: 0, backoff: false }, handler: async () => { runs.fail! += 1; throw new Error('일부러 실패'); } });
const keyedJob = defineJob<{ eventId: string }>({ name: 'test.keyed', timeoutSec: 30, dedupeKey: (d) => `ev:${d.eventId}`, handler: async () => { runs.keyed! += 1; await keyedGate; } });
const slowJob = defineJob({ name: 'test.slow', timeoutSec: 30, handler: async () => { slowStarted = true; await slowGate; slowFinished = true; } });
const stuckJob = defineJob({ name: 'test.stuck', timeoutSec: 30, retry: { limit: 2, delaySec: 60, backoff: false }, handler: () => new Promise<void>(() => {}) });
// F-300: 중단 신호(AbortSignal)에 바로 반응해 끝나는 작업 — 종료 대기 초과 뒤 집계에서 빠지면 안 된다
let abortableStarted = false;
let abortableAborted = false;
const abortableJob = defineJob({
  name: 'test.abortable', timeoutSec: 30, retry: { limit: 2, delaySec: 60, backoff: false },
  handler: (_d, ctx) => new Promise<void>((_, reject) => {
    abortableStarted = true;
    ctx.signal.addEventListener('abort', () => { abortableAborted = true; reject(new Error('중단 신호')); }, { once: true });
  }),
});
const registry = createRegistry([okJob, failJob, keyedJob, slowJob, stuckJob, abortableJob]);

const appUrl = () => rpg.uri('neodb_app');
const ownerUrl = () => rpg.uri('neodb_owner');
const config = (over: Partial<{ shutdownTimeoutSec: number }> = {}) => ({ databaseUrl: appUrl(), concurrency: 2, healthPort: 0, shutdownTimeoutSec: 10, ...over });

async function superQuery<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ connectionString: rpg.superUri() });
  await c.connect();
  try { return (await c.query<T>(sql, params)).rows; } finally { await c.end(); }
}

beforeAll(async () => {
  rpg = await startRolePg();
  const owner = createDb(ownerUrl(), 2);
  await migrate(owner.db, { migrationsFolder: `${root}packages/db/migrations` });
  await owner.pool.end();
});
afterAll(async () => { await rpg?.container.stop(); });

describe('worker 통합', () => {
  it('[T-P2-200] 설치 없이 런타임(neodb_app)만 시작하면 DDL을 하지 않고 이유를 보이며 실패한다', async () => {
    const w = createWorker({ config: config(), registry, log });
    const err = await w.start().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(WorkerStartError);
    expect((err as Error).message).toMatch(/npm run worker:install/);
    expect((err as Error).message).not.toMatch(/permission denied/i);
    expect(w.state()).toBe('stopped');
    const schemas = await superQuery<{ n: string }>("SELECT count(*)::text AS n FROM pg_namespace WHERE nspname = 'pgboss'");
    expect(schemas[0]!.n).toBe('0');
  });

  it.each([
    ['특수 역할 public', 'public', /PUBLIC/],
    ['특수 역할 PUBLIC', 'PUBLIC', /PUBLIC/],
    ['소유 계정 자신', 'neodb_owner', /소유 계정/],
    ['존재하지 않는 역할', 'neodb_nobody', /없습니다/],
    ['superuser', 'SUPER', /superuser/],
  ])('[T-P2-200] 권한 받을 대상이 %s이면 SQL을 실행하기 전에 거부한다(TP2200-01)', async (_why, role, msg) => {
    const appRole = role === 'SUPER' ? decodeURIComponent(new URL(rpg.superUri()).username) : role;
    const err = await installWorkerSchema({ ownerUrl: ownerUrl(), appRole, registry, log }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(msg);
    const schemas = await superQuery<{ n: string }>("SELECT count(*)::text AS n FROM pg_namespace WHERE nspname = 'pgboss'");
    expect(schemas[0]!.n).toBe('0');
  });

  it('[T-P2-200] 설치 명령(소유 계정)은 두 번 실행해도 안전하고 neodb_app에 DDL 없는 권한만 준다', async () => {
    const first = await installWorkerSchema({ ownerUrl: ownerUrl(), appRole: 'neodb_app', registry, log });
    const second = await installWorkerSchema({ ownerUrl: ownerUrl(), appRole: 'neodb_app', registry, log });
    expect(first.queues).toEqual(registry.list().map((d) => d.name));
    expect(second.created).toEqual([]);
    const [own] = await superQuery<{ owner: string }>("SELECT pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname = 'pgboss'");
    expect(own!.owner).toBe('neodb_owner');
    const [p] = await superQuery<{ usage: boolean; create: boolean; pub: boolean; jobrw: boolean; trunc: boolean }>(`SELECT
      has_schema_privilege('neodb_app', 'pgboss', 'USAGE') AS usage,
      has_schema_privilege('neodb_app', 'pgboss', 'CREATE') AS create,
      has_schema_privilege('public', 'pgboss', 'USAGE') AS pub,
      has_table_privilege('neodb_app', 'pgboss.job', 'SELECT,INSERT,UPDATE,DELETE') AS jobrw,
      has_table_privilege('neodb_app', 'pgboss.job', 'TRUNCATE') AS trunc`);
    expect(p).toEqual({ usage: true, create: false, pub: false, jobrw: true, trunc: false });
    const [q] = await superQuery<{ policy: string; retry_limit: number; expire_seconds: number }>(
      "SELECT policy, retry_limit, expire_seconds FROM pgboss.queue WHERE name = 'test.keyed'");
    expect(q).toEqual({ policy: 'exclusive', retry_limit: 3, expire_seconds: 30 });
  });

  it('[F-299] neodb_app 권한 — 런타임이 쓰는 pg-boss 표만 쓰기, 나머지(구독 등)는 SELECT만 · 모르는 표 없음(pg-boss 판 올림 감시)', async () => {
    const rows = await superQuery<{ t: string; parent: string | null; s: boolean; i: boolean; u: boolean; d: boolean }>(`SELECT c.relname AS t,
        (SELECT p.relname FROM pg_inherits h JOIN pg_class p ON p.oid = h.inhparent WHERE h.inhrelid = c.oid) AS parent,
        has_table_privilege('neodb_app', c.oid, 'SELECT') AS s, has_table_privilege('neodb_app', c.oid, 'INSERT') AS i,
        has_table_privilege('neodb_app', c.oid, 'UPDATE') AS u, has_table_privilege('neodb_app', c.oid, 'DELETE') AS d
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'pgboss' AND c.relkind IN ('r', 'p') ORDER BY 1`);
    const unknown = rows.filter((r) => !((r.parent ?? r.t) in RUNTIME_TABLE_PRIVILEGES));
    expect(unknown.map((r) => r.t)).toEqual([]);
    for (const r of rows) {
      const want = RUNTIME_TABLE_PRIVILEGES[r.parent ?? r.t]!.privs;
      expect({ t: r.t, s: r.s, i: r.i, u: r.u, d: r.d }).toEqual({ t: r.t, s: true, i: want.includes('INSERT'), u: want.includes('UPDATE'), d: want.includes('DELETE') });
    }
    const by = Object.fromEntries(rows.map((r) => [r.t, r]));
    expect(by.subscription).toMatchObject({ s: true, i: false, u: false, d: false });
    expect(by.version).toMatchObject({ s: true, i: false, u: true, d: false });
    expect(by.queue).toMatchObject({ s: true, i: true, u: true, d: false });
    expect(by.job_common).toMatchObject({ s: true, i: true, u: true, d: true });
  });

  it('[T-P2-200] 재시도 지연 상한 — 시작 검사가 비교하고, 정의에서 빼고 재설치하면 DB 값이 지워진다(TP2200-03)', async () => {
    const handler = async () => {};
    const capped = createRegistry([defineJob({ name: 'test.capped', timeoutSec: 30, retry: { backoff: true, delaySec: 5, delayMaxSec: 120 }, handler })]);
    const uncapped = createRegistry([defineJob({ name: 'test.capped', timeoutSec: 30, retry: { backoff: true, delaySec: 5 }, handler })]);
    const recapped = createRegistry([defineJob({ name: 'test.capped', timeoutSec: 30, retry: { backoff: true, delaySec: 5, delayMaxSec: 300 }, handler })]);
    const maxOf = async () => (await superQuery<{ m: number | null }>("SELECT retry_delay_max AS m FROM pgboss.queue WHERE name = 'test.capped'"))[0]!.m;
    const startFails = async (reg: typeof capped) => {
      const w = createWorker({ config: config(), registry: reg, log });
      const err = await w.start().catch((e: unknown) => e);
      if (!(err instanceof Error)) await w.stop('시험');
      return err;
    };
    await installWorkerSchema({ ownerUrl: ownerUrl(), appRole: 'neodb_app', registry: capped, log });
    expect(await maxOf()).toBe(120);
    // DB에는 상한 120 — 상한 없는 정의 · 다른 상한 정의로 시작하면 설정 불일치로 실패
    expect(await startFails(uncapped)).toBeInstanceOf(WorkerStartError);
    expect(((await startFails(recapped)) as Error).message).toMatch(/설정이 정의와 다릅니다/);
    // 상한을 뺀 정의로 재설치하면 DB 값이 null로 지워지고 시작 검사 통과
    await installWorkerSchema({ ownerUrl: ownerUrl(), appRole: 'neodb_app', registry: uncapped, log });
    expect(await maxOf()).toBeNull();
    expect(await startFails(uncapped)).toBeUndefined();
    expect(await startFails(capped)).toBeInstanceOf(WorkerStartError);
  });

  describe('런타임(neodb_app)', () => {
    let w: Worker;
    beforeAll(async () => {
      w = createWorker({ config: config(), registry, log, pollingIntervalSec: 0.5 });
      await w.start();
    });
    afterAll(async () => { if (w.state() !== 'stopped') await w.stop('시험 끝'); });

    const readyz = async () => (await fetch(`http://127.0.0.1:${w.healthPort()}/readyz`)).status;

    it('[T-P2-200] 시작하면 /healthz · /readyz 200', async () => {
      expect(w.state()).toBe('ready');
      expect((await fetch(`http://127.0.0.1:${w.healthPort()}/healthz`)).status).toBe(200);
      expect(await readyz()).toBe(200);
    });

    it('[T-P2-200] 보낸 작업은 handler가 한 번 실행하고 완료 상태가 된다', async () => {
      const id = await w.send('test.ok', { n: 1 });
      expect(id).toEqual(expect.any(String));
      await until(async () => (await w.findJob('test.ok', id!))?.state === 'completed');
      expect(runs.ok).toBe(1);
    });

    it('[T-P2-200] 계속 실패하는 작업은 재시도를 다 쓴 뒤 실패 목록에 보인다', async () => {
      const id = await w.send('test.fail', {});
      await until(async () => (await w.failedJobs('test.fail')).some((j) => j.id === id));
      expect(runs.fail).toBe(2); // 처음 1 + 재시도 1
      const [failed] = await w.failedJobs('test.fail');
      expect(failed).toMatchObject({ id, state: 'failed', retryCount: 1 });
    });

    it('[T-P2-200] 같은 업무 키를 두 번 보내면 한 번만 실행된다', async () => {
      const first = await w.send('test.keyed', { eventId: '42' });
      await until(() => runs.keyed === 1);
      const second = await w.send('test.keyed', { eventId: '42' });
      expect(first).toEqual(expect.any(String));
      expect(second).toBeNull();
      releaseKeyed();
      await until(async () => (await w.findJob('test.keyed', first!))?.state === 'completed');
      expect(runs.keyed).toBe(1);
    });

    it('[T-P2-200] 등록하지 않은 이름으로 보내면 실패한다', async () => {
      await expect(w.send('test.none', {})).rejects.toThrow(/등록되지 않은 작업/);
    });

    it('[T-P2-200] 정상 종료 — 실행 중 작업이 끝난 뒤 멈추고, 종료 중 /readyz는 503', async () => {
      const id = await w.send('test.slow', {});
      await until(() => slowStarted);
      const port = w.healthPort();
      const stopping = w.stop('시험 정상 종료');
      expect(w.state()).toBe('stopping');
      const during = await fetch(`http://127.0.0.1:${port}/readyz`);
      expect(during.status).toBe(503);
      expect(await during.json()).toEqual({ status: 'unavailable', reason: '종료 중' });
      expect(slowFinished).toBe(false);
      // 종료는 실행 중 작업을 기다린다 — 문을 열기 전에는 끝나지 않는다(시간에 기대지 않음, TP2200-06)
      const raced = await Promise.race([stopping.then(() => 'stopped'), new Promise((r) => setTimeout(() => r('waiting'), 300))]);
      expect(raced).toBe('waiting');
      expect(w.state()).toBe('stopping');
      releaseSlow();
      const result = await stopping;
      expect(slowFinished).toBe(true);
      expect(result).toEqual({ abandoned: 0 });
      expect(w.state()).toBe('stopped');
      const [row] = await superQuery<{ state: string }>('SELECT state FROM pgboss.job WHERE id = $1', [id]);
      expect(row!.state).toBe('completed');
    });
  });

  it('[T-P2-200] 유지 작업(supervise — 만료 · 보존 · 정리)을 neodb_app으로 돌려도 권한 오류가 없다', async () => {
    const errors: string[] = [];
    const b = new PgBoss(runtimeBossOptions(appUrl()));
    b.on('error', (e) => errors.push(String(e)));
    await b.start();
    try {
      await b.supervise();
    } finally {
      await b.stop({ graceful: false });
    }
    expect(errors).toEqual([]);
  });

  it('[T-P2-200] 종료 대기 시간을 넘기면 남은 작업을 pg-boss 재시도로 돌려놓고 이유를 남긴다', async () => {
    const w = createWorker({ config: config({ shutdownTimeoutSec: 1 }), registry, log, pollingIntervalSec: 0.5 });
    await w.start();
    const id = await w.send('test.stuck', {});
    await until(async () => (await w.findJob('test.stuck', id!))?.state === 'active');
    const result = await w.stop('시험 대기 초과');
    expect(result).toEqual({ abandoned: 1 });
    const [row] = await superQuery<{ state: string; retry_count: number }>('SELECT state, retry_count FROM pgboss.job WHERE id = $1', [id]);
    // pg-boss failWip: 남은 작업을 실패로 처리 — 재시도가 남았으면 retry 상태(재시도 횟수는 다음에 가져갈 때 오른다)
    expect(row!.state).toBe('retry');
    expect(records().some((r) => r.level === 'warn' && /대기 시간\(1초\)을 넘겨/.test(r.msg))).toBe(true);
  });

  it('[F-300] 종료 대기 초과로 중단 신호를 받자마자 끝나는 작업도 남긴 작업으로 세고 시간 초과 로그를 남긴다', async () => {
    abortableStarted = false;
    const before = lines.length;
    const w = createWorker({ config: config({ shutdownTimeoutSec: 1 }), registry, log, pollingIntervalSec: 0.5 });
    await w.start();
    const id = await w.send('test.abortable', {});
    await until(() => abortableStarted);
    const result = await w.stop('시험 대기 초과(중단 신호 반응)');
    expect(abortableAborted).toBe(true);
    expect(result).toEqual({ abandoned: 1 });
    const [row] = await superQuery<{ state: string }>('SELECT state FROM pgboss.job WHERE id = $1', [id]);
    expect(row!.state).toBe('retry');
    const mine = lines.slice(before).map((l) => JSON.parse(l) as { level: string; msg: string });
    expect(mine.some((r) => r.level === 'warn' && /대기 시간\(1초\)을 넘겨 실행 중 작업 1건/.test(r.msg))).toBe(true);
  });

  it('[T-P2-200] 명령 본체 — 설치(0) → worker 시작 → SIGTERM → 정상 종료 코드 0', async () => {
    const env = { DATABASE_URL: appUrl(), DATABASE_OWNER_URL: ownerUrl(), WORKER_HEALTH_PORT: '0', WORKER_SHUTDOWN_TIMEOUT_SEC: '5' };
    expect(await runInstall({ env, log, registry })).toBe(0);
    const proc = new EventEmitter();
    const exits: number[] = [];
    const w = await runWorker({ env, proc, exit: (c) => { exits.push(c); }, log, registry });
    expect(w?.state()).toBe('ready');
    expect((await fetch(`http://127.0.0.1:${w!.healthPort()}/readyz`)).status).toBe(200);
    proc.emit('SIGTERM');
    await until(() => exits.length > 0);
    expect(exits).toEqual([0]);
    expect(w!.state()).toBe('stopped');
  });

  it('[T-P2-200] 명령 본체 — DB에 닿지 않으면 worker는 이유를 남기고 종료 코드 1', async () => {
    const exits: number[] = [];
    const u = new URL(appUrl()); u.port = '1'; const bad = u.toString();
    const w = await runWorker({ env: { DATABASE_URL: bad, WORKER_HEALTH_PORT: '0' }, proc: new EventEmitter(), exit: (c) => { exits.push(c); }, log, registry });
    expect(w).toBeUndefined();
    expect(exits).toEqual([1]);
    expect(records().at(-1)!.msg).toMatch(/pg-boss 시작 오류/);
  });

  it('[T-P2-200] 런타임 내내 neodb_app 권한 오류(permission denied)가 없다', () => {
    const denied = records().filter((r) => /permission denied|must be owner/i.test(`${r.msg} ${r.err ?? ''}`));
    expect(denied).toEqual([]);
  });
});
