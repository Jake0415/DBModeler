import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool, QueryResult } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { dbcatParse, dbcatSql } from '../../../domain/src/dbcat.js';
import { dbcatMatch, dbcatMatchRunKey } from '../../../domain/src/dbcat-match.js';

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
const RUN = "insert into dbcat.match_runs (snapshot_id, kind, basis, ex, summary, input_key, created_by) values";
/** 한 트랜잭션(판을 만드는 저장과 같은 모양) — 끝나면 커밋, 오류면 되돌림 */
async function inTx<T>(c: Conn, fn: (q: (sql: string, args?: unknown[]) => Promise<QueryResult>) => Promise<T>): Promise<T> {
  const cl = await c.pool.connect();
  try {
    await cl.query('begin');
    const out = await fn((sql, args) => cl.query(sql, args as unknown[]));
    await cl.query('commit');
    return out;
  } catch (e) {
    await cl.query('rollback');
    throw e;
  } finally {
    cl.release();
  }
}

describe('T-P5-202 dbcat 스키마(0041)', () => {
  let pg: RolePg, owner: Conn, app: Conn;
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
    await app.pool.query(`${SRC} ('SRC-RQMS-OP', 'RQMS', 'OP', 'Oracle', '{RQMS}', 'tadm')`);
    await inTx(app, async (q) => {
      await q(`${SNAP} ('CAT-RQMS-OP-1', 'SRC-RQMS-OP', 1, 'SRC-RQMS-OP|RQMS', '[{"name":"t.csv","size":1,"hash":"x"}]', '{"t":1,"c":1,"k":1}')`);
      await q("insert into dbcat.snap_tables (snapshot_id, schema_name, table_name, table_type) values ('CAT-RQMS-OP-1', 'RQMS', 'PRJ_M', 'TABLE'), ('CAT-RQMS-OP-1', 'RQMS', 'prj_m', 'TABLE'), ('CAT-RQMS-OP-1', 'RQMS', ' PAD ', 'VIEW')");
      await q("insert into dbcat.snap_columns (snapshot_id, schema_name, table_name, column_name, data_type, data_length, char_used, nullable) values ('CAT-RQMS-OP-1', 'RQMS', 'PRJ_M', 'PRJ_ID', 'VARCHAR2', 10, 'B', 'N')");
      await q("insert into dbcat.snap_constraints (snapshot_id, schema_name, table_name, constraint_name, column_name, constraint_type) values ('CAT-RQMS-OP-1', 'RQMS', 'PRJ_M', 'PRJ_M_PK', 'PRJ_ID', 'P')");
    });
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
    expect(await pgErr(inTx(app, async (q) => { await q(`${SNAP} ('CAT-RQMS-OP-7', 'SRC-RQMS-OP', 7, 'f', '[]', '{}')`); await q("insert into dbcat.snap_columns (snapshot_id, schema_name, table_name, column_name, data_type) values ('CAT-RQMS-OP-7', 'RQMS', 'NOPE', 'A', 'CHAR')"); }))).toBe('23503 snap_columns_table_fk');
    expect(await pgErr(inTx(app, async (q) => { await q(`${SNAP} ('CAT-RQMS-OP-8', 'SRC-RQMS-OP', 8, 'f', '[]', '{}')`); await q("insert into dbcat.snap_tables (snapshot_id, schema_name, table_name) values ('CAT-RQMS-OP-8', 'RQMS', 'PRJ_M')"); await q("insert into dbcat.snap_constraints (snapshot_id, schema_name, table_name, constraint_name, column_name, constraint_type) values ('CAT-RQMS-OP-8', 'RQMS', 'PRJ_M', 'X', 'PRJ_ID', 'Z')"); }))).toBe('23514 snap_constraints_type_ck');
  });

  it('[BH-db-catalog-043][BH-db-catalog-051] 비교 실행 · 준수 실행 — match는 기준 필수, conform은 기준 없음, 실행 · 항목도 불변', async () => {
    const key = dbcatMatchRunKey({ basis: 'conf', exRev: 1, used: [{ area: 'A1', ver: 3, basis: 'conf', seq: null }] });
    const m = await inTx(app, (q) => q(`${RUN} ('CAT-RQMS-OP-1', 'match', 'conf', '{}', '{"rate":40}', $1, 'tmod') returning id`, [key]));
    const c = await inTx(app, (q) => q(`insert into dbcat.match_runs (snapshot_id, kind, ex, summary, input_key) values ('CAT-RQMS-OP-1', 'conform', '{}', '{}', 'conform|ex1|dict:g1') returning id`));
    expect(await pgErr(app.pool.query(`insert into dbcat.match_runs (snapshot_id, kind, ex, summary, input_key) values ('CAT-RQMS-OP-1', 'match', '{}', '{}', 'match|x|ex1|')`))).toBe('23514 match_runs_basis_ck');
    expect(await pgErr(app.pool.query(`insert into dbcat.match_runs (snapshot_id, kind, basis, ex, summary, input_key) values ('CAT-RQMS-OP-1', 'conform', 'work', '{}', '{}', 'conform|ex1|dict:g1')`))).toBe('23514 match_runs_basis_ck');
    // TP5202-03 재사용 키 — 같은 판 × 종류 × 키는 하나(동시 요청도 한 실행), 키 앞머리는 종류와 같다
    expect(await pgErr(app.pool.query(`${RUN} ('CAT-RQMS-OP-1', 'match', 'conf', '{}', '{}', $1, 'tmod')`, [key]))).toBe('23505 match_runs_input_uq');
    expect(await pgErr(app.pool.query(`${RUN} ('CAT-RQMS-OP-1', 'match', 'conf', '{}', '{}', 'conform|ex1|dict:g1', 'tmod')`))).toBe('23514 match_runs_input_ck');
    // 같은 버전에서 작업본을 더 고치면(seq 17 → 18) 다른 키 — 새 실행이 들어간다
    const w = (seq: number) => dbcatMatchRunKey({ basis: 'work', exRev: 1, used: [{ area: 'A1', ver: 4, basis: 'work', seq }] });
    await inTx(app, (q) => q(`${RUN} ('CAT-RQMS-OP-1', 'match', 'work', '{}', '{}', $1, 'tmod')`, [w(17)]));
    expect(await pgErr(inTx(app, (q) => q(`${RUN} ('CAT-RQMS-OP-1', 'match', 'work', '{}', '{}', $1, 'tmod')`, [w(18)])))).toBe('ok');
    // 저장된 실행에는 항목을 더할 수 없다(실행 요약과 항목이 어긋나지 않게) — 실행 · 항목은 한 트랜잭션
    expect(await pgErr(app.pool.query("insert into dbcat.match_items (run_id, seq, table_name, column_name, kind, items) values ($1, 1, 'PRJ_M', 'PRJ_ID', 'diff', '{길이}')", [m.rows[0].id]))).toBe('23514 dbcat_sealed');
    const m2 = await inTx(app, async (q) => {
      const r = await q(`${RUN} ('CAT-RQMS-OP-1', 'match', 'conf', '{}', '{}', 'match|conf|ex2|A1:conf:v3', 'tmod') returning id`);
      await q("insert into dbcat.match_items (run_id, seq, table_name, column_name, kind, items) values ($1, 1, 'PRJ_M', 'PRJ_ID', 'diff', '{길이}')", [r.rows[0].id]);
      return r;
    });
    const c2 = await inTx(app, async (q) => {
      const r = await q("insert into dbcat.match_runs (snapshot_id, kind, ex, summary, input_key) values ('CAT-RQMS-OP-1', 'conform', '{}', '{}', 'conform|ex1|dict:g2') returning id");
      await q("insert into dbcat.conform_items (run_id, schema_name, table_name, column_name, status, miss) values ($1, 'RQMS', 'PRJ_M', 'PRJ_ID', 'word', '{PRJ}')", [r.rows[0].id]);
      return r;
    });
    expect(m2.rows).toHaveLength(1);
    expect(await pgErr(inTx(app, (q) => q("insert into dbcat.conform_items (run_id, schema_name, table_name, column_name, status) values ($1, 'RQMS', 'PRJ_M', 'X', 'bad')", [c.rows[0].id])))).toBe('23514 dbcat_sealed');
    expect(await pgErr(inTx(app, async (q) => { const r = await q("insert into dbcat.match_runs (snapshot_id, kind, ex, summary, input_key) values ('CAT-RQMS-OP-1', 'conform', '{}', '{}', 'conform|ex1|dict:g3') returning id"); await q("insert into dbcat.conform_items (run_id, schema_name, table_name, column_name, status) values ($1, 'RQMS', 'PRJ_M', 'X', 'bad')", [r.rows[0].id]); }))).toBe('23514 conform_items_status_ck');
    expect(c2.rows).toHaveLength(1);
    const upd: Record<string, string> = { match_runs: 'created_by = created_by', match_items: "why = 'x'", conform_items: "why = 'x'" };
    for (const [t, set] of Object.entries(upd)) {
      expect(await pgErr(app.pool.query(`delete from dbcat.${t}`)), t).toBe('42501');
      expect(await pgErr(owner.pool.query(`update dbcat.${t} set ${set}`)), t).toBe('23514 dbcat_immutable');
    }
  });

  it('[TP5202-01][BH-db-catalog-019] 저장된 판에는 테이블 · 컬럼 · 제약 행을 더할 수 없다(판 불변 — 집계와 조회가 같다) · 앱 · 소유 계정 모두', async () => {
    const before = (await owner.pool.query("select (select count(*) from dbcat.snap_tables where snapshot_id = 'CAT-RQMS-OP-1')::int as t, (select count(*) from dbcat.snap_columns where snapshot_id = 'CAT-RQMS-OP-1')::int as c")).rows[0];
    for (const c of [app, owner]) {
      expect(await pgErr(c.pool.query("insert into dbcat.snap_tables (snapshot_id, schema_name, table_name) values ('CAT-RQMS-OP-1', 'RQMS', 'LATE_M')"))).toBe('23514 dbcat_sealed');
      expect(await pgErr(c.pool.query("insert into dbcat.snap_columns (snapshot_id, schema_name, table_name, column_name, data_type) values ('CAT-RQMS-OP-1', 'RQMS', 'PRJ_M', 'LATE_COL', 'CHAR')"))).toBe('23514 dbcat_sealed');
      expect(await pgErr(c.pool.query("insert into dbcat.snap_constraints (snapshot_id, schema_name, table_name, constraint_name, column_name, constraint_type) values ('CAT-RQMS-OP-1', 'RQMS', 'PRJ_M', 'LATE_UK', 'PRJ_ID', 'U')"))).toBe('23514 dbcat_sealed');
    }
    // 다른 판을 만드는 트랜잭션 안에서도 이미 저장된 판에는 못 더한다
    expect(await pgErr(inTx(app, async (q) => {
      await q(`${SNAP} ('CAT-RQMS-OP-2', 'SRC-RQMS-OP', 2, 'f', '[]', '{}')`);
      await q("insert into dbcat.snap_tables (snapshot_id, schema_name, table_name) values ('CAT-RQMS-OP-2', 'RQMS', 'NEW_M')");
      await q("insert into dbcat.snap_tables (snapshot_id, schema_name, table_name) values ('CAT-RQMS-OP-1', 'RQMS', 'LATE_M')");
    }))).toBe('23514 dbcat_sealed');
    expect((await owner.pool.query("select count(*)::int as n from dbcat.snapshots where id = 'CAT-RQMS-OP-2'")).rows[0].n).toBe(0);
    expect((await owner.pool.query("select (select count(*) from dbcat.snap_tables where snapshot_id = 'CAT-RQMS-OP-1')::int as t, (select count(*) from dbcat.snap_columns where snapshot_id = 'CAT-RQMS-OP-1')::int as c")).rows[0]).toEqual(before);
  });

  it('[TP5202-01][BH-db-catalog-017] 아직 보이지 않는 부모(다른 세션이 만드는 중인 판 · 실행)에는 행을 넣을 수 없다 — 그 뒤 부모가 커밋돼도 끼어든 행이 남지 않는다', async () => {
    const a = await app.pool.connect();
    try {
      await a.query('begin');
      await a.query(`${SNAP} ('CAT-RQMS-OP-5', 'SRC-RQMS-OP', 5, 'f', '[]', '{}')`);
      await a.query("insert into dbcat.snap_tables (snapshot_id, schema_name, table_name) values ('CAT-RQMS-OP-5', 'RQMS', 'OWN_M')");
      const r = await a.query("insert into dbcat.match_runs (snapshot_id, kind, ex, summary, input_key) values ('CAT-RQMS-OP-1', 'conform', '{}', '{}', 'conform|ex1|dict:race') returning id");
      // 다른 세션 — 부모가 안 보인다. 외래 키 검사는 A의 커밋을 기다렸다 통과하므로 트리거가 먼저 거부해야 한다
      const late = [
        pgErr(app.pool.query("insert into dbcat.snap_tables (snapshot_id, schema_name, table_name) values ('CAT-RQMS-OP-5', 'RQMS', 'RACE_M')")),
        pgErr(owner.pool.query("insert into dbcat.snap_tables (snapshot_id, schema_name, table_name) values ('CAT-RQMS-OP-5', 'RQMS', 'RACE_O')")),
        pgErr(app.pool.query("insert into dbcat.conform_items (run_id, schema_name, table_name, column_name, status) values ($1, 'RQMS', 'PRJ_M', 'RACE', 'word')", [r.rows[0].id])),
      ];
      await new Promise((res) => setTimeout(res, 300));
      await a.query('commit');
      expect(await Promise.all(late)).toEqual(['23514 dbcat_sealed', '23514 dbcat_sealed', '23514 dbcat_sealed']);
    } finally {
      a.release();
    }
    expect((await owner.pool.query("select table_name from dbcat.snap_tables where snapshot_id = 'CAT-RQMS-OP-5'")).rows.map((x) => x.table_name)).toEqual(['OWN_M']);
    expect((await owner.pool.query("select count(*)::int as n from dbcat.conform_items i join dbcat.match_runs r on r.id = i.run_id where r.input_key = 'conform|ex1|dict:race'")).rows[0].n).toBe(0);
    // 부모가 아예 없어도 같은 거부(판 · 실행은 그 트랜잭션에서 만든 것만)
    expect(await pgErr(app.pool.query("insert into dbcat.snap_tables (snapshot_id, schema_name, table_name) values ('CAT-NONE-OP-1', 'RQMS', 'X')"))).toBe('23514 dbcat_sealed');
  });

  it('[TP5202-09][BH-db-catalog-043] 영역이 많은 시스템(200개)의 긴 재사용 키도 저장 · 재사용(유일) — 색인은 키의 sha256', async () => {
    const used = Array.from({ length: 200 }, (_, i) => ({ area: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, ver: 12, basis: 'work' as const, seq: 123456 + i }));
    const key = dbcatMatchRunKey({ basis: 'work', exRev: 7, used });
    expect(key.length).toBeGreaterThan(8000);
    await inTx(app, (q) => q(`${RUN} ('CAT-RQMS-OP-1', 'match', 'work', '{}', '{}', $1, 'tmod')`, [key]));
    expect(await pgErr(app.pool.query(`${RUN} ('CAT-RQMS-OP-1', 'match', 'work', '{}', '{}', $1, 'tmod')`, [key]))).toBe('23505 match_runs_input_uq');
    const row = (await app.pool.query("select input_hash, input_hash = encode(sha256(convert_to(input_key, 'UTF8')), 'hex') as ok from dbcat.match_runs where input_key = $1", [key])).rows[0];
    expect(row).toEqual({ input_hash: expect.stringMatching(/^[0-9a-f]{64}$/), ok: true });
    // 키 해시는 DB가 계산한다 — 앱이 다른 값을 넣지 못한다
    expect(await pgErr(app.pool.query(`insert into dbcat.match_runs (snapshot_id, kind, ex, summary, input_key, input_hash) values ('CAT-RQMS-OP-1', 'conform', '{}', '{}', 'conform|ex1|dict:h', 'x')`))).toBe('428C9');
  });

  it('[TP5202-01][BH-db-catalog-017] 판을 만드는 트랜잭션 안에서는 저장점(savepoint · 중첩 트랜잭션)을 거쳐도 판 행을 넣을 수 있다', async () => {
    await inTx(app, async (q) => {
      await q('savepoint a');
      await q(`${SNAP} ('CAT-RQMS-OP-3', 'SRC-RQMS-OP', 3, 'f', '[]', '{}')`);
      await q('release savepoint a');
      await q('savepoint b');
      await q("insert into dbcat.snap_tables (snapshot_id, schema_name, table_name) values ('CAT-RQMS-OP-3', 'RQMS', 'SP_M')");
      await q("insert into dbcat.snap_columns (snapshot_id, schema_name, table_name, column_name, data_type) values ('CAT-RQMS-OP-3', 'RQMS', 'SP_M', 'A', 'CHAR')");
      await q('release savepoint b');
    });
    expect((await owner.pool.query("select count(*)::int as n from dbcat.snap_columns where snapshot_id = 'CAT-RQMS-OP-3'")).rows[0].n).toBe(1);
    expect(await pgErr(app.pool.query("insert into dbcat.snap_tables (snapshot_id, schema_name, table_name) values ('CAT-RQMS-OP-3', 'RQMS', 'LATE_M')"))).toBe('23514 dbcat_sealed');
  });

  it('[TP5202-04][BH-db-catalog-009][BH-db-catalog-044] PostgreSQL 추출 SQL을 실제 DB에 돌린 결과 → dbcatParse → dbcatMatch — TIMESTAMP(6) · NUMERIC(15,2) · VARCHAR(20) 일치', async () => {
    await owner.pool.query('create schema pgx');
    await owner.pool.query('create table pgx.ord_m (ord_id varchar(20) not null primary key, ord_amt numeric(15,2), reg_ts timestamp(6), upd_ts timestamp(3) with time zone)');
    const src = { id: 'SRC-PGX-OP', dbms: 'PostgreSQL' as const, schemas: ['pgx'] };
    const parts = dbcatSql(src).split(/^-- \d\) (\w+)\.csv(?: {2}\(.*)?$/m);
    const files = [];
    for (let i = 1; i < parts.length; i += 2) {
      const r = await owner.pool.query(parts[i + 1]!);
      const cell = (v: unknown) => { const x = v == null ? '' : String(v); return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
      const text = [r.fields.map((f) => f.name).join(','), ...r.rows.map((row) => r.fields.map((f) => cell(row[f.name])).join(','))].join('\n');
      files.push({ name: `${parts[i]}.csv`, size: text.length, text });
    }
    expect(files.map((f) => f.name)).toEqual(['tables.csv', 'columns.csv', 'constraints.csv']);
    const p = dbcatParse(files, src);
    expect(p.blocks).toEqual([]);
    expect(p.data.columns.map((c) => `${c.c} ${c.dt}`)).toEqual(['ord_id CHARACTER VARYING(20)', 'ord_amt NUMERIC(15,2)', 'reg_ts TIMESTAMP(6) WITHOUT TIME ZONE', 'upd_ts TIMESTAMP(3) WITH TIME ZONE']);
    const res = dbcatMatch({ id: 'CAT-PGX-OP-1', data: p.data }, src, { noConf: [], areas: [{ area: 'A1', name: '주문', ver: 1, label: 'v1 확정본', tables: [{ t: 'ORD_M', cols: [
      { c: 'ORD_ID', raw: 'VARCHAR(20)', pk: true, nn: true, fk: false },
      { c: 'ORD_AMT', raw: 'NUMERIC(15,2)', pk: false, nn: false, fk: false },
      { c: 'REG_TS', raw: 'TIMESTAMP(6)', pk: false, nn: false, fk: false },
      { c: 'UPD_TS', raw: 'TIMESTAMP(3) WITH TIME ZONE', pk: false, nn: false, fk: false },
    ] }] }] });
    expect(res.rows.map((r) => `${r.c}:${r.kind}`)).toEqual(['ORD_ID:same', 'ORD_AMT:same', 'REG_TS:same', 'UPD_TS:same']);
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
