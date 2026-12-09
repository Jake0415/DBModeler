import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, schema, type Db } from '../../src/index.js';

// T-P2-G6F18 마이그레이션 0019 — model.snapshots.schema_name(제출 당시 시스템 스키마 · BH-ddl-027).
// 0018까지 쓰던 DB를 올려도 기존 사본 행은 그대로(schema_name null = 지금 시스템 스키마), 지우는 변경이 없으며, 되돌리기 SQL(머리 주석)로 칸 · 제약만 걷어 낸다.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
const TAG = '0019_snapshot_schema_name';
const BEFORE = 18;
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const c = x.code ? x : x.cause ?? {};
    return [c.code ?? 'unknown', c.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

/** 0000 ~ 0018만 담은 마이그레이션 폴더(올리기 전 DB) */
function upToBefore(): string {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-0018-'));
  cpSync(migrations, dir, { recursive: true });
  const journalFile = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(journalFile, 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
  for (const e of j.entries.filter((x) => x.idx > BEFORE)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= BEFORE);
  writeFileSync(journalFile, JSON.stringify(j));
  return dir;
}

const sqlFile = (): string => readFileSync(join(migrations, `${TAG}.sql`), 'utf8');
/** 머리 주석의 되돌리기 SQL(‘-- 되돌리기’ 다음 줄들의 ‘--   <문장>;’) */
const downSql = (): string[] => {
  const lines = sqlFile().split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith('-- 되돌리기'));
  const out: string[] = [];
  for (const l of lines.slice(at + 1)) {
    const m = /^--\s{3}(.+;)\s*$/.exec(l);
    if (!m) break;
    out.push(m[1]!);
  }
  return out;
};
const upSql = (): string[] => sqlFile().split('--> statement-breakpoint').map((s) => s.split(/\r?\n/).filter((l) => !l.startsWith('--')).join('\n').trim()).filter(Boolean);

describe('[BH-ddl-027] 0018 → 0019 사본 스키마 이름', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let tmp: string;
  let area: string;
  let oldSnap: string;

  const cols = async (): Promise<string[]> =>
    (await owner.pool.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'model' and table_name = 'snapshots' and column_name = 'schema_name'",
    )).rows.map((r) => r.column_name);
  const insSnap = (hash: string, extra = '', vals: unknown[] = []) =>
    app.pool.query(
      `insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver${extra ? ', schema_name' : ''}) values ($1, 1, $2, '{}'::jsonb, 0, 'tmod', 1${extra ? ', $3' : ''}) returning id`,
      [area, hash, ...vals],
    );

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    tmp = upToBefore();
    await migrate(owner.db, { migrationsFolder: tmp });
    app = createDb(pg.uri('neodb_app'), 2);
    const q = (s: string, v: unknown[] = []) => app.pool.query(s, v);
    await q(`insert into catalog.naming_templates (id, ver, table_pattern, pk_pattern, fk_pattern, index_pattern, created_by) values ('default', 1, 'a', 'b', 'c', 'd', 'tadm')`);
    await q(`insert into catalog.systems (code, name, dbms, schema_name) values ('SN', '사본 스키마 시스템', 'Oracle', 'SN_OLD')`);
    area = (await q(`insert into catalog.areas (system_code, name) values ('SN', '사본 영역') returning id`)).rows[0].id as string;
    expect(await cols()).toEqual([]);
    oldSnap = (await insSnap('a'.repeat(64))).rows[0].id as string;
    await migrate(owner.db, { migrationsFolder: migrations });
  }, 180_000);

  afterAll(async () => {
    await Promise.all([owner?.pool.end(), app?.pool.end()]);
    await pg?.container.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it('[BH-ddl-027] 칸이 생기고 올리기 전 사본 행은 그대로 · schema_name null(= 지금 시스템 스키마)', async () => {
    expect(await cols()).toEqual(['schema_name']);
    const r = await app.pool.query('select id, hash, schema_name from model.snapshots');
    expect(r.rows).toEqual([{ id: oldSnap, hash: 'a'.repeat(64), schema_name: null }]);
  });

  it('[BH-ddl-027] 새 사본은 제출 당시 스키마를 남긴다(drizzle 칸 schemaName) · 빈 이름은 제약으로 막는다', async () => {
    const id = (await insSnap('b'.repeat(64), 'schema', ['SN_AT_SUBMIT'])).rows[0].id as string;
    const row = (await app.db.select().from(schema.snapshots).where(eq(schema.snapshots.id, id)))[0]!;
    expect(row.schemaName).toBe('SN_AT_SUBMIT');
    expect(await pgErr(insSnap('c'.repeat(64), 'schema', ['  ']))).toBe('23514 snapshots_schema_name_ck');
    expect(await pgErr(insSnap('d'.repeat(64), 'schema', ['']))).toBe('23514 snapshots_schema_name_ck');
  });

  it('[BH-ddl-027] 되돌리기 — 머리 주석의 SQL로 칸 · 제약만 걷어 내고(사본 행 수 그대로) 다시 올릴 수 있다', async () => {
    const down = downSql();
    expect(down).toHaveLength(2);
    const before = (await owner.pool.query('select count(*)::int n from model.snapshots')).rows[0].n as number;
    expect(before).toBe(2);
    for (const s of down) await owner.pool.query(s);
    expect(await cols()).toEqual([]);
    expect((await owner.pool.query("select count(*)::int n from pg_constraint where conname = 'snapshots_schema_name_ck'")).rows[0].n).toBe(0);
    expect((await owner.pool.query('select count(*)::int n from model.snapshots')).rows[0].n).toBe(before);
    for (const s of upSql()) await owner.pool.query(s);
    expect(await cols()).toEqual(['schema_name']);
    expect((await app.pool.query('select count(*)::int n from model.snapshots where schema_name is null')).rows[0].n).toBe(before);
  });
});
