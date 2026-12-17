import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { INITDB_SQL, startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';

// T-P6-201 수정 2(D-187) — 0050 위 · 아래: 0049 DB에 기존 실행 기록이 있는 채로 올리면 새 칸은 NULL(기존 행 그대로),
// 운영 쓰기 역할(neodb_ops_worker — NOLOGIN, 슈퍼유저로 붙어 세션 역할을 바꾼다)이 새 칸을 쓰고 읽는다, rollback/0050-down.sql로 내리면
// 마지막 적용 확인 뒤 칸 · 색인 · 적용 기록만 빠지고(행은 그대로) 다시 올릴 수 있다.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
interface Journal { entries: Array<{ idx: number; tag: string }> }
const tmps: string[] = [];

function upTo(last: number): string {
  const dir = mkdtempSync(join(tmpdir(), `neodb-201-${last}-`));
  tmps.push(dir);
  cpSync(migrations, dir, { recursive: true });
  const file = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(file, 'utf8')) as Journal;
  for (const e of j.entries.filter((x) => x.idx > last)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= last);
  writeFileSync(file, JSON.stringify(j));
  return dir;
}

describe('T-P6-201 0050 ops.job_runs.queue_job_id', () => {
  let pg: RolePg;
  let c: { db: Db; pool: Pool };
  let worker: Pool;

  beforeAll(async () => {
    pg = await startRolePg();
    const s = new Pool({ connectionString: pg.superUri(), max: 1 });
    try { await s.query('create database neodb_201_q'); } finally { await s.end(); }
    const r = await pg.psqlFile(INITDB_SQL[1], 'neodb_201_q');
    expect(r.exitCode, r.output).toBe(0);
    c = createDb(pg.uri('neodb_owner', 'neodb_201_q'), 2);
    worker = new Pool({ connectionString: pg.superUri('neodb_201_q'), options: '-c role=neodb_ops_worker', max: 1 });
  }, 180_000);
  afterAll(async () => {
    await worker?.end();
    await c?.pool.end();
    await pg?.container.stop();
    for (const d of tmps) rmSync(d, { recursive: true, force: true });
  });

  const q = (s: string, p: unknown[] = []) => c.pool.query(s, p);
  const hasCol = async () => (await q(`select count(*)::int n from information_schema.columns where table_schema = 'ops' and table_name = 'job_runs' and column_name = 'queue_job_id'`)).rows[0].n === 1;
  const last = async () => (await q('select hash from drizzle.__drizzle_migrations order by created_at desc, id desc limit 1')).rows[0].hash as string;

  it('위(0049 → 0050) · 운영 역할 쓰기 · 아래(rollback/0050-down.sql) · 다시 위', async () => {
    await migrate(c.db, { migrationsFolder: upTo(49) });
    const h49 = await last();
    await q(`insert into ops.job_runs (job, scheduled_for, attempt, result) values ('iam.expire-accounts', now(), 1, 'running')`);
    expect(await hasCol()).toBe(false);

    await migrate(c.db, { migrationsFolder: migrations });
    expect(await hasCol()).toBe(true);
    expect((await q(`select job, result, queue_job_id from ops.job_runs`)).rows).toEqual([{ job: 'iam.expire-accounts', result: 'running', queue_job_id: null }]);
    expect((await q(`select count(*)::int n from pg_indexes where schemaname = 'ops' and indexname = 'job_runs_queue_job_idx'`)).rows[0].n).toBe(1);

    // 운영 쓰기 역할 — 표 단위 권한(0048)이 새 칸에도 닿는다
    const qid = '00000000-0000-4000-8000-0000000000aa';
    const ins = await worker.query(`insert into ops.job_runs (job, scheduled_for, attempt, result, queue_job_id) values ('iam.expire-accounts', now() - interval '1 day', 2, 'running', $1) returning id`, [qid]);
    expect((await worker.query(`select queue_job_id from ops.job_runs where id = $1`, [ins.rows[0].id])).rows[0].queue_job_id).toBe(qid);
    await worker.query(`update ops.job_runs set result = 'killed', ended_at = now(), error = 'killed' where queue_job_id = $1`, [qid]);
    // uuid가 아닌 값은 받지 않는다
    expect(await worker.query(`update ops.job_runs set queue_job_id = 'j' where id = $1`, [ins.rows[0].id]).then(() => 'ok', (e: { code?: string }) => e.code)).toBe('22P02');

    // 아래 — 마지막 적용이 0050이 아니면 멈춘다
    const down = readFileSync(fileURLToPath(new URL('../../rollback/0050-down.sql', import.meta.url)), 'utf8');
    const run = async (): Promise<string> => {
      const k = await c.pool.connect();
      try { await k.query(down); return 'ok'; } catch (e) { await k.query('ROLLBACK'); return String((e as Error).message); } finally { k.release(); }
    };
    await q("insert into drizzle.__drizzle_migrations (hash, created_at) values ('later', 9999999999999)");
    expect(await run()).toMatch(/0050이 아닙니다/);
    expect(await hasCol()).toBe(true);
    await q("delete from drizzle.__drizzle_migrations where hash = 'later'");
    expect(await run()).toBe('ok');
    expect(await hasCol()).toBe(false);
    expect(await last()).toBe(h49);
    expect((await q(`select count(*)::int n from ops.job_runs`)).rows[0].n).toBe(2);

    // 다시 위 — 칸은 비어서 돌아온다(행은 그대로)
    await migrate(c.db, { migrationsFolder: migrations });
    expect(await hasCol()).toBe(true);
    expect((await q(`select count(*)::int n from ops.job_runs where queue_job_id is null`)).rows[0].n).toBe(2);
  });
});
