import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, schema, workOfRow, type Db } from '../../src/index.js';

// T-P2-G6F12 마이그레이션 0017 — model.model_versions 작성 상태 칸(work_st · work_rev · work_start_at · work_done_at · work_done_by).
// 0016까지 쓰던 DB를 올려도 기존 행은 비어 있고(= 기록 없음), 지우는 변경이 없으며, 되돌리기 SQL(머리 주석)로 칸만 걷어 낼 수 있다.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
const TAG = '0017_work_state';
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const c = x.code ? x : x.cause ?? {};
    return [c.code ?? 'unknown', c.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

/** 0000 ~ 0016만 담은 마이그레이션 폴더(올리기 전 DB) */
function upTo0016(): string {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-0016-'));
  cpSync(migrations, dir, { recursive: true });
  const journalFile = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(journalFile, 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
  for (const e of j.entries.filter((x) => x.idx > 16)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= 16);
  writeFileSync(journalFile, JSON.stringify(j));
  return dir;
}

const sqlFile = (): string => readFileSync(join(migrations, `${TAG}.sql`), 'utf8');
/** 머리 주석의 되돌리기 SQL(‘-- 되돌리기:’ 다음 줄들의 ‘--   <문장>;’) */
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

const WORK_COLS = ['work_done_at', 'work_done_by', 'work_rev', 'work_st', 'work_start_at'];

describe('[BH-model-528] 0016 → 0017 작성 상태 칸', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let tmp: string;
  let areaOld: string;
  let areaNew: string;

  const cols = async (): Promise<string[]> =>
    (await owner.pool.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'model' and table_name = 'model_versions' and column_name like 'work\\_%' order by 1",
    )).rows.map((r) => r.column_name);
  const set = (area: string, s: string) => app.pool.query(`update model.model_versions set ${s} where area_id = $1 and ver = 1`, [area]);

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    tmp = upTo0016();
    await migrate(owner.db, { migrationsFolder: tmp });
    app = createDb(pg.uri('neodb_app'), 2);
    const q = (s: string, v: unknown[] = []) => app.pool.query(s, v);
    await q(`insert into catalog.naming_templates (id, ver, table_pattern, pk_pattern, fk_pattern, index_pattern, created_by) values ('default', 1, 'a', 'b', 'c', 'd', 'tadm')`);
    await q(`insert into catalog.systems (code, name, dbms, schema_name) values ('WK', '작성 상태 시스템', 'Oracle', 'WK')`);
    areaOld = (await q(`insert into catalog.areas (system_code, name) values ('WK', '올리기 전 영역') returning id`)).rows[0].id as string;
    expect(await cols()).toEqual([]);
    await migrate(owner.db, { migrationsFolder: migrations });
    areaNew = (await q(`insert into catalog.areas (system_code, name) values ('WK', '올린 뒤 영역') returning id`)).rows[0].id as string;
  }, 180_000);

  afterAll(async () => {
    await Promise.all([owner?.pool.end(), app?.pool.end()]);
    await pg?.container.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it('[BH-model-528] 칸 다섯 개가 생기고, 올리기 전 행 · 새 행 모두 비어 있다(= 기록 없음, 버전 행 수 그대로)', async () => {
    expect(await cols()).toEqual(WORK_COLS);
    const r = await app.pool.query('select area_id, ver, state, rev, work_st, work_rev::int work_rev, work_start_at, work_done_at, work_done_by from model.model_versions order by created_at');
    expect(r.rows).toEqual([areaOld, areaNew].map((area_id) => (
      { area_id, ver: 1, state: 'edit', rev: '1', work_st: null, work_rev: 0, work_start_at: null, work_done_at: null, work_done_by: null }
    )));
  });

  it('[BH-model-528] 스키마(drizzle) 읽기 — 기록 없음은 null, 있으면 WorkState(ver · st · rev · ISO 시각 · by)', async () => {
    const row = async (area: string) => (await app.db.select().from(schema.modelVersions).where(eq(schema.modelVersions.areaId, area)))[0]!;
    expect(workOfRow(await row(areaOld))).toBeNull();
    expect(await pgErr(set(areaOld, "work_st = 'done', work_rev = 2, work_start_at = '2026-12-01T00:00:00Z', work_done_at = '2026-12-09T03:00:00Z', work_done_by = 'tmod'"))).toBe('ok');
    expect(workOfRow(await row(areaOld))).toEqual({ ver: 1, st: 'done', rev: 2, startAt: '2026-12-01T00:00:00.000Z', doneAt: '2026-12-09T03:00:00.000Z', by: 'tmod' });
    expect(await pgErr(set(areaOld, "work_st = 'doing', work_rev = 3, work_done_at = null, work_done_by = null"))).toBe('ok');
    expect(workOfRow(await row(areaOld))).toEqual({ ver: 1, st: 'doing', rev: 3, startAt: '2026-12-01T00:00:00.000Z' });
  });

  it('[BH-model-530][BH-model-531] 제약 model_versions_work_ck — 값 목록 · rev · 시작일 · 완료 칸 짝', async () => {
    const CK = '23514 model_versions_work_ck';
    const bad = [
      "work_st = 'todo', work_rev = 1, work_start_at = now()", // 작업 전은 기록하지 않는다
      "work_st = 'review', work_rev = 1, work_start_at = now()",
      "work_st = 'doing', work_rev = 0, work_start_at = now()", // 기록이 있으면 rev 1 이상
      "work_st = 'doing', work_rev = 1", // 시작일 없음
      "work_st = 'done', work_rev = 1, work_start_at = now()", // 완료인데 완료일 · 사람 없음
      "work_st = 'done', work_rev = 1, work_start_at = now(), work_done_at = now()",
      "work_st = 'done', work_rev = 1, work_start_at = now(), work_done_at = now(), work_done_by = '  '",
      "work_st = 'doing', work_rev = 1, work_start_at = now(), work_done_at = now(), work_done_by = 'tmod'", // 풀었으면 완료 칸을 지운다
      "work_st = 'done', work_rev = 1, work_start_at = now(), work_done_at = now() - interval '1 day', work_done_by = 'tmod'", // 완료가 시작보다 앞
      'work_rev = 1', // 기록 없음인데 rev만
      'work_start_at = now()',
      'work_rev = 1, work_start_at = now()', // [TP2G6F12-02] work_st가 NULL이면 둘째 갈래가 NULL이 돼 통과하던 빈틈
      "work_rev = 2, work_start_at = now(), work_done_at = now(), work_done_by = 'tmod'",
    ];
    for (const s of bad) expect(await pgErr(set(areaNew, s)), s).toBe(CK);
    expect(await pgErr(set(areaNew, "work_st = 'doing', work_rev = 1, work_start_at = now()"))).toBe('ok');
    expect(await pgErr(set(areaNew, "work_st = 'done', work_rev = 2, work_done_at = now(), work_done_by = 'tmod'"))).toBe('ok');
  });

  it('[BH-model-528] 작성 상태 칸은 버전 rev와 따로 간다 — work_rev만 오르고 버전 rev는 그대로', async () => {
    const r = await app.pool.query("select rev::int rev, work_rev::int work_rev from model.model_versions where area_id = $1 and ver = 1", [areaNew]);
    expect(r.rows).toEqual([{ rev: 1, work_rev: 2 }]);
  });

  it('[BH-model-528] 되돌리기 — 머리 주석의 SQL로 칸 · 제약만 걷어 내고(행은 그대로) 다시 올릴 수 있다', async () => {
    const down = downSql();
    expect(down.length).toBeGreaterThanOrEqual(1);
    const before = (await owner.pool.query('select count(*)::int n from model.model_versions')).rows[0].n as number;
    for (const s of down) await owner.pool.query(s);
    expect(await cols()).toEqual([]);
    expect((await owner.pool.query("select count(*)::int n from pg_constraint where conname = 'model_versions_work_ck'")).rows[0].n).toBe(0);
    expect((await owner.pool.query('select count(*)::int n from model.model_versions')).rows[0].n).toBe(before);
    for (const s of upSql()) await owner.pool.query(s);
    expect(await cols()).toEqual(WORK_COLS);
    const r = await app.pool.query('select count(*)::int n from model.model_versions where work_st is null and work_rev = 0');
    expect(r.rows[0].n).toBe(before);
  });
});
