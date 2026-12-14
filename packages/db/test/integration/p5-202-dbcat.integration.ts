import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';

// T-P5-202 — 0041 dbcat 스키마: 판 불변 · 원천 고정 칸 · 앱 계정 권한 · CAT-9(원천이 남은 코드는 예약을 풀지 못함)
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return [x.code ?? 'unknown', x.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

const SRC = "insert into dbcat.sources (id, system_code, env, dbms, schemas, created_by) values";
const SNAP = "insert into dbcat.snapshots (id, source_id, seq, fingerprint, files, counts) values";

describe('T-P5-202 dbcat 스키마(0041)', () => {
  let pg: RolePg, owner: Conn, app: Conn;
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
    await app.pool.query(`${SRC} ('SRC-RQMS-OP', 'RQMS', 'OP', 'Oracle', '{RQMS}', 'tadm')`);
    await app.pool.query(`${SNAP} ('CAT-RQMS-OP-1', 'SRC-RQMS-OP', 1, 'SRC-RQMS-OP|RQMS', '[{"name":"t.csv","size":1,"hash":"x"}]', '{"t":1,"c":1,"k":1}')`);
    await app.pool.query("insert into dbcat.snap_tables (snapshot_id, schema_name, table_name, table_type) values ('CAT-RQMS-OP-1', 'RQMS', 'PRJ_M', 'TABLE'), ('CAT-RQMS-OP-1', 'RQMS', 'prj_m', 'TABLE'), ('CAT-RQMS-OP-1', 'RQMS', ' PAD ', 'VIEW')");
    await app.pool.query("insert into dbcat.snap_columns (snapshot_id, schema_name, table_name, column_name, data_type, data_length, char_used, nullable) values ('CAT-RQMS-OP-1', 'RQMS', 'PRJ_M', 'PRJ_ID', 'VARCHAR2', 10, 'B', 'N')");
    await app.pool.query("insert into dbcat.snap_constraints (snapshot_id, schema_name, table_name, constraint_name, column_name, constraint_type) values ('CAT-RQMS-OP-1', 'RQMS', 'PRJ_M', 'PRJ_M_PK', 'PRJ_ID', 'P')");
  });
  afterAll(async () => {
    await app?.pool.end();
    await owner?.pool.end();
    await pg?.container.stop();
  });

  it('[BH-db-catalog-029] 원천 id = SRC-<시스템>-<환경> · 시스템 × 환경 하나 · 스키마 1개 이상 · 값 목록', async () => {
    expect(await pgErr(app.pool.query(`${SRC} ('SRC-RQMS-QA', 'RQMS', 'OP', 'Oracle', '{RQMS}', 'tadm')`))).toBe('23514 sources_id_ck');
    expect(await pgErr(app.pool.query(`${SRC} ('SRC-RQMS-OP', 'RQMS', 'OP', 'Oracle', '{RQMS}', 'tadm')`))).toMatch(/^23505/);
    expect(await pgErr(app.pool.query(`${SRC} ('SRC-RQMS-DV', 'RQMS', 'DV', 'Oracle', '{}', 'tadm')`))).toBe('23514 sources_schemas_ck');
    expect(await pgErr(app.pool.query(`${SRC} ('SRC-RQMS-DV', 'RQMS', 'DV', 'DB2', '{A}', 'tadm')`))).toBe('23514 sources_dbms_ck');
    expect(await pgErr(app.pool.query(`${SRC} ('SRC-rq-DV', 'rq', 'DV', 'Oracle', '{A}', 'tadm')`))).toBe('23514 sources_code_ck');
  });

  it('[BH-db-catalog-031] 원천은 스키마 · 상태 · 제외 규칙만 바꾸고(앱 계정 칸 권한) 시스템 · 환경 · DBMS는 소유 계정도 못 바꾼다 · 지우지 못한다', async () => {
    await app.pool.query(`update dbcat.sources set schemas = '{RQMS,RQ2}', status = 'stopped', ex = '{"tables":[],"cols":[],"views":false}', rev = rev + 1 where id = 'SRC-RQMS-OP'`);
    expect((await app.pool.query("select schemas, status, rev from dbcat.sources where id = 'SRC-RQMS-OP'")).rows[0]).toEqual({ schemas: ['RQMS', 'RQ2'], status: 'stopped', rev: '2' });
    expect(await pgErr(app.pool.query("update dbcat.sources set dbms = 'MySQL' where id = 'SRC-RQMS-OP'"))).toBe('42501');
    expect(await pgErr(owner.pool.query("update dbcat.sources set dbms = 'MySQL' where id = 'SRC-RQMS-OP'"))).toBe('23514 sources_fixed');
    expect(await pgErr(app.pool.query("delete from dbcat.sources where id = 'SRC-RQMS-OP'"))).toBe('42501');
    expect(await pgErr(owner.pool.query("delete from dbcat.sources where id = 'SRC-RQMS-OP'"))).toBe('23514 dbcat_immutable');
    expect(await pgErr(app.pool.query(`update dbcat.sources set ex = '[1]' where id = 'SRC-RQMS-OP'`))).toBe('23514 sources_ex_ck');
  });

  it('[BH-db-catalog-019] 판 · 판 행은 불변 — 앱 계정은 바꾸기 · 지우기 권한이 없고 소유 계정도 트리거가 막는다', async () => {
    for (const t of ['snapshots', 'snap_tables', 'snap_columns', 'snap_constraints']) {
      expect(await pgErr(app.pool.query(`delete from dbcat.${t}`)), t).toBe('42501');
      expect(await pgErr(owner.pool.query(`delete from dbcat.${t}`)), t).toBe('23514 dbcat_immutable');
    }
    expect(await pgErr(app.pool.query("update dbcat.snapshots set seq = 9"))).toBe('42501');
    expect(await pgErr(owner.pool.query("update dbcat.snap_columns set data_type = 'X'"))).toBe('23514 dbcat_immutable');
    expect((await owner.pool.query('select count(*)::int as n from dbcat.snap_columns')).rows[0].n).toBe(1);
  });

  it('[BH-db-catalog-034][BH-db-catalog-017] 이름은 원래 철자(대소문자 · 공백) 따로 보관 · 원천마다 seq 하나 · 판 행은 판 · 테이블에 묶임', async () => {
    const r = await owner.pool.query("select table_name from dbcat.snap_tables where snapshot_id = 'CAT-RQMS-OP-1' order by table_name collate \"C\"");
    expect(r.rows.map((x) => x.table_name)).toEqual([' PAD ', 'PRJ_M', 'prj_m']);
    expect(await pgErr(app.pool.query(`${SNAP} ('CAT-RQMS-OP-1b', 'SRC-RQMS-OP', 1, 'f', '[]', '{}')`))).toBe('23505 snapshots_source_seq_uq');
    expect(await pgErr(app.pool.query(`${SNAP} ('CAT-X-1', 'SRC-NONE-OP', 1, 'f', '[]', '{}')`))).toBe('23503 snapshots_source_fk');
    expect(await pgErr(app.pool.query(`${SNAP} ('CAT-RQMS-OP-0', 'SRC-RQMS-OP', 0, 'f', '[]', '{}')`))).toBe('23514 snapshots_seq_ck');
    expect(await pgErr(app.pool.query("insert into dbcat.snap_columns (snapshot_id, schema_name, table_name, column_name, data_type) values ('CAT-RQMS-OP-1', 'RQMS', 'NOPE', 'A', 'CHAR')"))).toBe('23503 snap_columns_table_fk');
    expect(await pgErr(app.pool.query("insert into dbcat.snap_constraints (snapshot_id, schema_name, table_name, constraint_name, column_name, constraint_type) values ('CAT-RQMS-OP-1', 'RQMS', 'PRJ_M', 'X', 'PRJ_ID', 'Z')"))).toBe('23514 snap_constraints_type_ck');
  });

  it('[BH-db-catalog-043][BH-db-catalog-051] 비교 실행 · 준수 실행 — match는 기준 필수, conform은 기준 없음, 실행 · 항목도 불변', async () => {
    const m = await app.pool.query(`insert into dbcat.match_runs (snapshot_id, kind, basis, ex, summary, created_by) values ('CAT-RQMS-OP-1', 'match', 'conf', '{}', '{"rate":40}', 'tmod') returning id`);
    const c = await app.pool.query(`insert into dbcat.match_runs (snapshot_id, kind, ex, summary) values ('CAT-RQMS-OP-1', 'conform', '{}', '{}') returning id`);
    expect(await pgErr(app.pool.query(`insert into dbcat.match_runs (snapshot_id, kind, ex, summary) values ('CAT-RQMS-OP-1', 'match', '{}', '{}')`))).toBe('23514 match_runs_basis_ck');
    expect(await pgErr(app.pool.query(`insert into dbcat.match_runs (snapshot_id, kind, basis, ex, summary) values ('CAT-RQMS-OP-1', 'conform', 'work', '{}', '{}')`))).toBe('23514 match_runs_basis_ck');
    await app.pool.query("insert into dbcat.match_items (run_id, seq, table_name, column_name, kind, items) values ($1, 1, 'PRJ_M', 'PRJ_ID', 'diff', '{길이}')", [m.rows[0].id]);
    await app.pool.query("insert into dbcat.conform_items (run_id, schema_name, table_name, column_name, status, miss) values ($1, 'RQMS', 'PRJ_M', 'PRJ_ID', 'word', '{PRJ}')", [c.rows[0].id]);
    expect(await pgErr(app.pool.query("insert into dbcat.conform_items (run_id, schema_name, table_name, column_name, status) values ($1, 'RQMS', 'PRJ_M', 'X', 'bad')", [c.rows[0].id]))).toBe('23514 conform_items_status_ck');
    const upd: Record<string, string> = { match_runs: 'created_by = created_by', match_items: "why = 'x'", conform_items: "why = 'x'" };
    for (const [t, set] of Object.entries(upd)) {
      expect(await pgErr(app.pool.query(`delete from dbcat.${t}`)), t).toBe('42501');
      expect(await pgErr(owner.pool.query(`update dbcat.${t} set ${set}`)), t).toBe('23514 dbcat_immutable');
    }
  });

  it('[F-036][BH-db-catalog-017] CAT-9 — 원천이 남은 코드는 예약을 풀지 못하고(23001 dbcat_code_held), 원천이 없는 코드는 풀린다', async () => {
    await owner.pool.query("insert into catalog.reserved_system_codes (code, name) values ('RQMS', 'RQMS(삭제)'), ('FREE', '빈 코드')");
    expect(await pgErr(app.pool.query("delete from catalog.reserved_system_codes where code = 'RQMS'"))).toBe('23001 dbcat_code_held');
    expect(await pgErr(app.pool.query("delete from catalog.reserved_system_codes where code = 'FREE'"))).toBe('ok');
    expect((await owner.pool.query('select code from catalog.reserved_system_codes')).rows).toEqual([{ code: 'RQMS' }]);
  });

  it('[BH-db-catalog-014][BH-db-catalog-018] 미리보기는 판이 아니다 — 앱이 상태 · 결과를 채우고 지울 수 있다 · ready면 결과 · 판 행이 있어야 한다', async () => {
    const ins = "insert into dbcat.previews (source_id, fingerprint, status, files, created_by, expires_at) values ('SRC-RQMS-OP', 'SRC-RQMS-OP|RQMS', $1, $2, 'tmod', now() + interval '1 hour') returning id";
    const files = JSON.stringify([{ name: 'c.xlsx', size: 10, sha256: 'a'.repeat(64), key: `uploads/2026/12/${'a'.repeat(64)}.xlsx` }]);
    const id = (await app.pool.query(ins, ['reading', files])).rows[0].id as string;
    expect(await pgErr(app.pool.query("update dbcat.previews set status = 'ready' where id = $1", [id]))).toBe('23514 previews_ready_ck');
    await app.pool.query(`update dbcat.previews set status = 'ready', result = '{"ok":true,"blocks":[]}', data = '{"tables":[],"columns":[],"cons":[]}', updated_at = now() where id = $1`, [id]);
    expect(await pgErr(app.pool.query("update dbcat.previews set fingerprint = 'x' where id = $1", [id]))).toBe('42501');
    expect(await pgErr(app.pool.query(ins, ['reading', '[]']))).toBe('23514 previews_files_ck');
    expect(await pgErr(app.pool.query(ins, ['done', files]))).toBe('23514 previews_status_ck');
    expect((await app.pool.query('delete from dbcat.previews where id = $1', [id])).rowCount).toBe(1);
  });

  it('[ARCH-13.7] 읽기 전용 계정은 dbcat을 읽기만 · 트리거 함수는 PUBLIC · 앱이 직접 부를 수 없다', async () => {
    const r = await owner.pool.query(`select
      has_schema_privilege('neodb_ro', 'dbcat', 'USAGE') as ro_usage,
      has_table_privilege('neodb_ro', 'dbcat.snapshots', 'SELECT') as ro_sel,
      has_table_privilege('neodb_ro', 'dbcat.snapshots', 'INSERT') as ro_ins,
      has_table_privilege('neodb_backup', 'dbcat.snapshots', 'SELECT') as bk_sel,
      has_function_privilege('neodb_app', 'dbcat.code_held()', 'EXECUTE') as app_exec`);
    expect(r.rows[0]).toEqual({ ro_usage: true, ro_sel: true, ro_ins: false, bk_sel: false, app_exec: false });
  });
});
