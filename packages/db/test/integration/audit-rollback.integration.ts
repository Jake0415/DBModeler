import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { pinnedPostgresImage } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { insertAudit } from '../../src/audit.js';
import type { Pool } from 'pg';

// T-P1-03b 되돌리기 SQL(packages/db/rollback/0001-down.sql) 검증 — 새 컨테이너에서만 돌린다(개발 DB neodb에는 실행하지 않는다).
// 추적 ID 없음. neodb에는 처음 0001(sha256 19e0064a…, LF 줄 끝)이 적용돼 있다 — 그 사본(test/fixtures)을 먼저 적용해 neodb 상태를 만들고,
// 되돌린 뒤 수정 1의 0001(7daf666f…)을 적용한다(조정자가 병합 때 neodb에 하는 순서). 새 0001도 같은 SQL로 되돌릴 수 있는지 본다.

const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
const downSql = readFileSync(fileURLToPath(new URL('../../rollback/0001-down.sql', import.meta.url)), 'utf8');
const lf = (s: string) => s.replace(/\r\n/g, '\n');
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const OLD_0001 = lf(readFileSync(fileURLToPath(new URL('../fixtures/0001_audit_partition.19e0064a.sql', import.meta.url)), 'utf8'));
const NEW_0001 = lf(readFileSync(join(migrations, '0001_audit_partition.sql'), 'utf8'));
const NEODB_0001_HASH = '19e0064a195e4b75558f27a72858621e7a1f3406bfc5196160e61d4288c2f922';
const NEW_0001_HASH = '7daf666f0f6bc2088e165a263ae13c9469ec95d3e025f797856c6bf6a5383027';
const CREATED_AT_0001 = 1796198280770;

/** 0000 + (있으면) 주어진 0001 본문으로 된 마이그레이션 폴더 — 줄 끝은 LF(drizzle이 기록하는 해시가 저장소 파일과 같게) */
function migrationFolder(sql0001: string | null): string {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-mig-'));
  mkdirSync(join(dir, 'meta'));
  const journal = JSON.parse(readFileSync(join(migrations, 'meta/_journal.json'), 'utf8')) as { entries: Array<{ tag: string; when: number }> };
  const [first, second] = journal.entries;
  writeFileSync(join(dir, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: sql0001 === null ? [first] : [first, second] }));
  writeFileSync(join(dir, `${first!.tag}.sql`), lf(readFileSync(join(migrations, `${first!.tag}.sql`), 'utf8')));
  if (sql0001 !== null) writeFileSync(join(dir, `${second!.tag}.sql`), sql0001);
  return dir;
}

async function migrateWith(db: Db, sql0001: string | null): Promise<void> {
  const dir = migrationFolder(sql0001);
  try { await migrate(db, { migrationsFolder: dir }); } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** 되돌리기 SQL은 전용 연결로 — 실패하면 그 연결의 트랜잭션을 되돌리고 돌려준다 */
async function runDown(pool: Pool): Promise<void> {
  const c = await pool.connect();
  try { await c.query(downSql); } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}

async function tables(pool: Pool): Promise<string[]> {
  const { rows } = await pool.query<{ t: string }>(
    `select c.relname || ':' || c.relkind::text as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'audit' and c.relkind in ('r','p') order by 1`);
  return rows.map((r) => r.t);
}

async function recorded0001(pool: Pool): Promise<string[]> {
  const { rows } = await pool.query<{ hash: string }>('select hash from drizzle.__drizzle_migrations where created_at = $1', [CREATED_AT_0001]);
  return rows.map((r) => r.hash);
}

/** 되돌린 뒤 0001 전 상태인지 — 옛 표 하나 · 이름 · 시퀀스 · 함수 없음 · 적용 기록 1건 */
async function expectPre0001(pool: Pool): Promise<void> {
  expect(await tables(pool)).toEqual(['events:r']);
  const meta = await pool.query<{ pk: string; seq: string; fn: number; mig: number; idx: string }>(
    `select (select conname from pg_constraint where conrelid = 'audit.events'::regclass and contype = 'p') as pk,
            pg_get_serial_sequence('audit.events', 'id') as seq,
            (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'audit') as fn,
            (select count(*)::int from drizzle.__drizzle_migrations) as mig,
            (select string_agg(indexname, ',' order by indexname) from pg_indexes where schemaname = 'audit') as idx`);
  expect(meta.rows[0]).toEqual({ pk: 'events_pkey', seq: 'audit.events_id_seq', fn: 0, mig: 1, idx: 'events_actor_idx,events_at_idx,events_pkey' });
}

describe('0001 되돌리기 SQL — 행을 잃지 않고 0001 전 상태로', () => {
  let container: StartedPostgreSqlContainer;
  let db: Db;
  let pool: Pool;

  beforeAll(async () => {
    container = await new PostgreSqlContainer(pinnedPostgresImage())
      .withDatabase('neodb_it').withUsername('neodb').withPassword('neodb-it').start();
    ({ db, pool } = createDb(container.getConnectionUri(), 4));
    await migrateWith(db, null);
    await pool.query(`insert into audit.events (at, act, actor_id) values ('2025-05-05T00:00:00Z', '옛 행 1', 'kim'), (now(), '옛 행 2', null)`);
    await migrateWith(db, OLD_0001); // neodb 상태 — 처음 0001이 적용됨
    // 0001 뒤에 새로 쓰인 행(전후 값 없음 — 지금 main 코드가 쓰는 모양)
    await db.transaction((tx) => insertAudit(tx, { act: '0001 뒤 행', actor: { id: 'lee', name: '이' } }));
  });
  afterAll(async () => { await pool?.end(); await container?.stop(); });

  it('0001 해시: neodb 기록 = 처음 0001 사본, 새 해시 = 지금 0001 파일(LF) — 되돌리기 SQL은 둘 다 받는다', async () => {
    expect(sha256(OLD_0001)).toBe(NEODB_0001_HASH);
    expect(sha256(NEW_0001)).toBe(NEW_0001_HASH);
    expect(downSql).toContain(NEODB_0001_HASH);
    expect(downSql).toContain(NEW_0001_HASH);
    expect(await recorded0001(pool)).toEqual([NEODB_0001_HASH]);
  });

  it('적용 기록 해시가 다르면 아무것도 바꾸지 않고 멈춘다', async () => {
    await pool.query('update drizzle.__drizzle_migrations set hash = $1 where created_at = $2', ['다른 해시', CREATED_AT_0001]);
    const before = await tables(pool);
    await expect(runDown(pool)).rejects.toThrow(/되돌리기 중단: 적용 기록/);
    expect(await tables(pool)).toEqual(before);
  });

  it('전후 값이 담긴 행이 있으면 값을 잃지 않게 멈춘다', async () => {
    await pool.query('update drizzle.__drizzle_migrations set hash = $1 where created_at = $2', [NEODB_0001_HASH, CREATED_AT_0001]);
    await db.transaction((tx) => insertAudit(tx, { act: '전후 값 행', actor: null, before: { a: 1 }, after: { a: 2 } }));
    await expect(runDown(pool)).rejects.toThrow(/전후 값이 담긴 행 1개/);
    await pool.query("delete from audit.events where act = '전후 값 행'"); // 시험 준비 행 정리(시험 컨테이너 전용)
  });

  it('neodb(처음 0001)를 되돌리면 옛 표 · 행이 돌아오고, 수정 1의 0001을 적용하면 해시 7daf666f… · 고친 함수가 된다', async () => {
    const ids = (await pool.query<{ id: string; act: string }>('select id, act from audit.events order by id')).rows;
    expect(ids.map((r) => r.act)).toEqual(['옛 행 1', '옛 행 2', '0001 뒤 행']);
    await runDown(pool);
    await expectPre0001(pool);
    expect((await pool.query<{ id: string; act: string }>('select id, act from audit.events order by id')).rows).toEqual(ids);
    // 다시 0001(수정 1) — 세 행이 모두 파티션 표로 복사된다
    await migrateWith(db, NEW_0001);
    expect(await recorded0001(pool)).toEqual([NEW_0001_HASH]);
    const again = await pool.query<{ n: string }>('select audit.events_legacy_check() as n');
    expect(Number(again.rows[0]!.n)).toBe(3);
    // 고친 함수 — 뉴욕 세션에서도 UTC 다음 달(4월)을 만든다(리뷰 TP103b-01)
    const c = await pool.connect();
    try {
      await c.query("set time zone 'America/New_York'");
      const made = await c.query<{ name: string }>("select audit.ensure_events_partitions('2036-03-01T00:30:00Z', 1) as name");
      expect(made.rows.map((r) => r.name).sort()).toEqual(['events_y2036m03', 'events_y2036m04']);
    } finally { await c.query('reset time zone'); c.release(); }
  });

  it('수정 1의 0001(7daf666f…)도 같은 SQL로 되돌리고 다시 적용할 수 있다', async () => {
    const ids = (await pool.query<{ id: string; act: string }>('select id, act from audit.events order by id')).rows;
    await runDown(pool);
    await expectPre0001(pool);
    expect((await pool.query<{ id: string; act: string }>('select id, act from audit.events order by id')).rows).toEqual(ids);
    await migrateWith(db, NEW_0001);
    expect(await recorded0001(pool)).toEqual([NEW_0001_HASH]);
    const again = await pool.query<{ n: string }>('select audit.events_legacy_check() as n');
    expect(Number(again.rows[0]!.n)).toBe(3);
  });
});
