import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
// 추적 ID 없음. 이 SQL은 neodb에 기록된 옛 0001(sha256 19e0064a…, LF 줄 끝)용이다 — 0001을 고치면 이 시험은
// 옛 0001 사본으로 돌리도록 바꾼다(조정자가 병합 때 neodb를 맞추는 데 쓴다).

const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
const downSql = readFileSync(fileURLToPath(new URL('../../rollback/0001-down.sql', import.meta.url)), 'utf8');
const NEODB_0001_HASH = '19e0064a195e4b75558f27a72858621e7a1f3406bfc5196160e61d4288c2f922';
const CREATED_AT_0001 = 1796198280770;

function onlyFirstMigration(): string {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-mig0000-'));
  mkdirSync(join(dir, 'meta'));
  const journal = JSON.parse(readFileSync(join(migrations, 'meta/_journal.json'), 'utf8')) as { entries: Array<{ tag: string }> };
  const first = journal.entries[0]!;
  writeFileSync(join(dir, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: [first] }));
  copyFileSync(join(migrations, `${first.tag}.sql`), join(dir, `${first.tag}.sql`));
  return dir;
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

describe('0001 되돌리기 SQL — 행을 잃지 않고 0001 전 상태로', () => {
  let container: StartedPostgreSqlContainer;
  let db: Db;
  let pool: Pool;

  beforeAll(async () => {
    container = await new PostgreSqlContainer(pinnedPostgresImage())
      .withDatabase('neodb_it').withUsername('neodb').withPassword('neodb-it').start();
    ({ db, pool } = createDb(container.getConnectionUri(), 4));
    const old = onlyFirstMigration();
    try { await migrate(db, { migrationsFolder: old }); } finally { rmSync(old, { recursive: true, force: true }); }
    await pool.query(`insert into audit.events (at, act, actor_id) values ('2025-05-05T00:00:00Z', '옛 행 1', 'kim'), (now(), '옛 행 2', null)`);
    await migrate(db, { migrationsFolder: migrations });
    // 0001 뒤에 새로 쓰인 행(전후 값 없음 — 지금 main 코드가 쓰는 모양)
    await db.transaction((tx) => insertAudit(tx, { act: '0001 뒤 행', actor: { id: 'lee', name: '이' } }));
  });
  afterAll(async () => { await pool?.end(); await container?.stop(); });

  it('neodb에 기록된 0001 해시는 지금 0001 파일(LF 줄 끝)의 sha256과 같다', () => {
    const lf = readFileSync(join(migrations, '0001_audit_partition.sql'), 'utf8').replace(/\r\n/g, '\n');
    expect(createHash('sha256').update(lf).digest('hex')).toBe(NEODB_0001_HASH);
    expect(downSql).toContain(NEODB_0001_HASH);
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

  it('되돌리면 옛 표 이름 · 제약 · 시퀀스가 돌아오고, 0001 뒤에 쓴 행까지 남으며, 0001을 다시 적용할 수 있다', async () => {
    const ids = (await pool.query<{ id: string; act: string }>('select id, act from audit.events order by id')).rows;
    expect(ids.map((r) => r.act)).toEqual(['옛 행 1', '옛 행 2', '0001 뒤 행']);
    await runDown(pool);
    expect(await tables(pool)).toEqual(['events:r']);
    const after = (await pool.query<{ id: string; act: string }>('select id, act from audit.events order by id')).rows;
    expect(after).toEqual(ids);
    const meta = await pool.query<{ pk: string; seq: string; fn: number; mig: number; idx: string }>(
      `select (select conname from pg_constraint where conrelid = 'audit.events'::regclass and contype = 'p') as pk,
              pg_get_serial_sequence('audit.events', 'id') as seq,
              (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'audit') as fn,
              (select count(*)::int from drizzle.__drizzle_migrations) as mig,
              (select string_agg(indexname, ',' order by indexname) from pg_indexes where schemaname = 'audit') as idx`);
    expect(meta.rows[0]).toEqual({ pk: 'events_pkey', seq: 'audit.events_id_seq', fn: 0, mig: 1, idx: 'events_actor_idx,events_at_idx,events_pkey' });
    // 다시 0001 — 세 행이 모두 파티션 표로 복사된다
    await migrate(db, { migrationsFolder: migrations });
    const again = await pool.query<{ n: string }>('select audit.events_legacy_check() as n');
    expect(Number(again.rows[0]!.n)).toBe(3);
  });
});
