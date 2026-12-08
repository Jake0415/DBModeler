import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { changeBatches, namingTemplates, ydocCheckpoints } from '../../src/schema.js';

// T-P2-406k 마이그레이션 0015 — ydoc_checkpoints.stats · change_batches.request_key(작업본 시점 목록 · 되돌리기 멱등 근거).
// 0000 ~ 0014를 먼저 적용해 기존 행을 만든 뒤 0015를 적용해 기존 행이 null 그대로인지 본다.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const c = x.code ? x : x.cause ?? {};
    return [c.code ?? 'unknown', c.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

describe('작업본 시점 · 되돌리기 칸(0015)', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;
  let area: string;
  let oldBatch: string;
  const state = Buffer.from([0x00, 0x01]);

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    // 0014까지 담은 임시 journal로 먼저 적용해 0015 전 기존 행을 만든 뒤, 전체 journal로 0015를 적용한다.
    const { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const tmp = mkdtempSync(join(tmpdir(), 'mig0014-'));
    cpSync(migrations, tmp, { recursive: true });
    const jPath = join(tmp, 'meta', '_journal.json');
    const j = JSON.parse(readFileSync(jPath, 'utf8')) as { entries: Array<{ tag: string }> };
    j.entries = j.entries.filter((e) => e.tag <= '0014_zzz');
    writeFileSync(jPath, JSON.stringify(j));
    await migrate(owner.db, { migrationsFolder: tmp });
    rmSync(tmp, { recursive: true, force: true });

    app = createDb(pg.uri('neodb_app'), 4);
    ro = createDb(pg.uri('neodb_ro'), 1);
    await app.db.insert(namingTemplates).values({ id: 'default', ver: 1, tablePattern: 'TB_%(EntityStdName)', pkPattern: 'x', fkPattern: 'y', indexPattern: 'z', createdBy: 'tadm' });
    await app.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ('ERP', '전사자원', 'Oracle', 'ERP')");
    const r = await app.pool.query<{ id: string }>("insert into catalog.areas (system_code, name) values ('ERP', '인사') returning id");
    area = r.rows[0]!.id;
    // 0015 전 기존 행(열 이름 없이 넣는다)
    oldBatch = randomUUID();
    await app.pool.query("insert into model.change_batches (id, area_id, ver, kind, by, seq_from) values ($1, $2, 1, 'import_excel', 'tmod', 1)", [oldBatch, area]);
    await app.pool.query("insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'before_import', $2, 1)", [area, state]);

    await migrate(owner.db, { migrationsFolder: migrations });
  });
  afterAll(async () => {
    for (const c of [app, ro, owner]) await c?.pool.end();
    await pg?.container.stop();
  });

  it('[ARCH-13.1] 0015 적용 — 두 열 · 검사 · 부분 고유 색인이 있다', async () => {
    const cols = await owner.pool.query<{ t: string; c: string; dt: string; n: string }>(
      `select table_name t, column_name c, data_type dt, is_nullable n from information_schema.columns
        where table_schema = 'model' and ((table_name = 'ydoc_checkpoints' and column_name = 'stats') or (table_name = 'change_batches' and column_name = 'request_key')) order by 1`);
    expect(cols.rows).toEqual([
      { t: 'change_batches', c: 'request_key', dt: 'text', n: 'YES' },
      { t: 'ydoc_checkpoints', c: 'stats', dt: 'jsonb', n: 'YES' },
    ]);
    const cks = await owner.pool.query<{ n: string }>("select conname n from pg_constraint where conname in ('ydoc_checkpoints_stats_ck', 'change_batches_request_key_ck') order by 1");
    expect(cks.rows.map((x) => x.n)).toEqual(['change_batches_request_key_ck', 'ydoc_checkpoints_stats_ck']);
    const ix = await owner.pool.query<{ d: string }>("select indexdef d from pg_indexes where schemaname = 'model' and indexname = 'change_batches_request_key_uq'");
    expect(ix.rows[0]!.d).toMatch(/UNIQUE INDEX .* \(request_key\) WHERE \(request_key IS NOT NULL\)/);
  });

  it('[ARCH-13.1] 기존 행은 두 열 모두 null 그대로(데이터를 지우거나 고치지 않음)', async () => {
    const b = await owner.pool.query('select request_key from model.change_batches where id = $1', [oldBatch]);
    expect(b.rows[0]).toEqual({ request_key: null });
    const c = await owner.pool.query('select stats, state from model.ydoc_checkpoints where area_id = $1 and seq = 0', [area]);
    expect(c.rows[0]).toEqual({ stats: null, state });
  });

  it('[ARCH-13.1][W-4] 권한 — 표 단위 GRANT가 새 열에 그대로: 앱 SELECT · INSERT, 새 열 UPDATE 없음, 읽기 전용 SELECT만', async () => {
    const q = (role: string, t: string, c: string, p: string) => `has_column_privilege('${role}', '${t}', '${c}', '${p}')`;
    const { rows } = await owner.pool.query(`select
      ${q('neodb_app', 'model.ydoc_checkpoints', 'stats', 'SELECT')} cs, ${q('neodb_app', 'model.ydoc_checkpoints', 'stats', 'INSERT')} ci,
      ${q('neodb_app', 'model.ydoc_checkpoints', 'stats', 'UPDATE')} cu,
      ${q('neodb_app', 'model.change_batches', 'request_key', 'SELECT')} bs, ${q('neodb_app', 'model.change_batches', 'request_key', 'INSERT')} bi,
      ${q('neodb_app', 'model.change_batches', 'request_key', 'UPDATE')} bu,
      ${q('neodb_ro', 'model.ydoc_checkpoints', 'stats', 'SELECT')} ros, ${q('neodb_ro', 'model.ydoc_checkpoints', 'stats', 'INSERT')} roi,
      ${q('neodb_ro', 'model.change_batches', 'request_key', 'SELECT')} rbs, ${q('neodb_ro', 'model.change_batches', 'request_key', 'UPDATE')} rbu,
      ${q('neodb_backup', 'model.change_batches', 'request_key', 'SELECT')} bk`);
    expect(rows[0]).toEqual({ cs: true, ci: true, cu: false, bs: true, bi: true, bu: false, ros: true, roi: false, rbs: true, rbu: false, bk: false });
  });

  it('[ARCH-13.1][W-4] 앱 계정이 stats를 넣고 읽는다 — 객체만, 배열 · 숫자는 검사 위반, UPDATE는 거부', async () => {
    const stats = { entities: 3, attrs: 12, relations: 2 };
    await app.db.insert(ydocCheckpoints).values({ areaId: area, ver: 1, seq: 5, kind: 'daily_first', state, schemaVer: 1, stats, by: 'tmod' });
    const r = await app.pool.query('select stats from model.ydoc_checkpoints where area_id = $1 and seq = 5', [area]);
    expect(r.rows[0]!.stats).toEqual(stats);
    await app.db.insert(ydocCheckpoints).values({ areaId: area, ver: 1, seq: 6, kind: 'periodic', state, schemaVer: 1 });
    expect(await pgErr(app.pool.query("insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver, stats) values ($1, 1, 7, 'manual', '\\x00', 1, '[1]')", [area])))
      .toBe('23514 ydoc_checkpoints_stats_ck');
    expect(await pgErr(app.pool.query("insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver, stats) values ($1, 1, 7, 'manual', '\\x00', 1, '3')", [area])))
      .toBe('23514 ydoc_checkpoints_stats_ck');
    expect(await pgErr(app.pool.query("update model.ydoc_checkpoints set stats = '{}' where area_id = $1", [area]))).toBe('42501');
  });

  it('[ARCH-13.1][W-5] request_key — 같은 키 두 번은 고유 위반, null 여러 개는 허용, 빈 문자열 · 300자 넘음은 검사 위반, UPDATE는 거부', async () => {
    const key = `checkpoint_restore:${area}:1:${'a'.repeat(32)}`;
    const ins = (requestKey: string | null, seqFrom: number) =>
      app.db.insert(changeBatches).values({ id: randomUUID(), areaId: area, ver: 1, kind: 'restore', by: 'tmod', seqFrom, requestKey });
    await ins(key, 10);
    expect(await pgErr(ins(key, 11))).toBe('23505 change_batches_request_key_uq');
    await ins(null, 12);
    await ins(null, 13);
    expect(await pgErr(ins('', 14))).toBe('23514 change_batches_request_key_ck');
    expect(await pgErr(ins('k'.repeat(301), 15))).toBe('23514 change_batches_request_key_ck');
    await ins('k'.repeat(300), 16);
    const r = await app.pool.query<{ k: string }>('select request_key k from model.change_batches where request_key = $1', [key]);
    expect(r.rows).toHaveLength(1);
    expect(await pgErr(app.pool.query("update model.change_batches set request_key = 'x' where area_id = $1", [area]))).toBe('42501');
  });

  it('[ARCH-13.1] 읽기 전용 계정은 두 열을 읽기만 한다', async () => {
    const r = await ro.pool.query<{ n: number }>('select count(request_key)::int n from model.change_batches where area_id = $1', [area]);
    expect(r.rows[0]!.n).toBe(2);
    const c = await ro.pool.connect();
    try {
      await c.query('begin read write');
      expect(await pgErr(c.query("insert into model.change_batches (id, area_id, ver, kind, by, seq_from, request_key) values ($1, $2, 1, 'restore', 'x', 1, 'zz')", [randomUUID(), area]))).toBe('42501');
    } finally { await c.query('rollback'); c.release(); }
  });
});
