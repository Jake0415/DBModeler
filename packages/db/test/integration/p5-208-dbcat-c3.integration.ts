import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';

// T-P5-208 — 0044 DB 카탈로그 C3: 가져오기 출처 dbcat(묶음 · 변경 묶음) · 영구 삭제 때 원천 보관 사본(C3-6 · F-036). 앱 계정으로 넣고 제약 · 트리거를 본다
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };
const SHA = 'b'.repeat(64);

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return [x.code ?? 'unknown', x.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}
const SRC = "insert into dbcat.sources (id, system_code, env, dbms, schemas, created_by) values ($1, $2, 'OP', 'Oracle', $3, 'tadm')";

describe('T-P5-208 0044 — 가져오기 출처 dbcat · 삭제한 시스템 보관 사본', () => {
  let pg: RolePg, owner: Conn, app: Conn, area: string;
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
    await owner.pool.query("insert into iam.users (id, name, mail) values ('tmod', '모델러', 'tmod@example.test'), ('tadm', '관리자', 'tadm@example.test')");
    await owner.pool.query("insert into catalog.naming_templates (id, ver, table_pattern, pk_pattern, fk_pattern, index_pattern, created_by) values ('default', 1, 'TB_%(EntityStdName)', 'x', 'y', 'z', 'tadm') on conflict do nothing");
    await app.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ('ERP', '전사자원', 'Oracle', 'ERP'), ('LEGACY', '구 민원관리', 'Oracle', 'LEGACY')");
    area = (await app.pool.query<{ id: string }>("insert into catalog.areas (system_code, name) values ('ERP', '인사') returning id")).rows[0]!.id;
  });
  afterAll(async () => {
    await app?.pool.end();
    await owner?.pool.end();
    await pg?.container.stop();
  });

  it('[C3-5] 앱 계정이 kind dbcat 묶음(방언 없음)과 변경 묶음 import_dbcat을 넣는다 — 모르는 종류는 거절', async () => {
    const batch = (kind: string) => app.pool.query(
      'insert into intake.batches (id, kind, system_code, target, area_id, status, by, file_name, file_key, file_sha256, file_bytes) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)',
      [randomUUID(), kind, 'ERP', 'existing_area', area, 'ready', 'tmod', 'DB 카탈로그 CAT-ERP-OP-3', 'dbcat-snapshot/CAT-ERP-OP-3', SHA, 0],
    );
    expect(await pgErr(batch('dbcat'))).toBe('ok');
    expect(await pgErr(batch('catalog'))).toBe('23514 batches_kind_ck');
    const cb = (kind: string) => app.pool.query('insert into model.change_batches (id, area_id, ver, kind, by, seq_from) values ($1, $2, 1, $3, $4, 1)', [randomUUID(), area, kind, 'tmod']);
    expect(await pgErr(cb('import_dbcat'))).toBe('ok');
    expect(await pgErr(cb('import_catalog'))).toBe('23514 change_batches_kind_ck');
    expect((await app.pool.query("select kind, dbms from intake.batches")).rows).toEqual([{ kind: 'dbcat', dbms: null }]);
  });

  it('[F-036][C3-6] 영구 삭제(예약 행 넣기)와 같은 트랜잭션에서 원천에 시스템 이름 · 영구 삭제일 사본이 적히고, 그 뒤에는 바꿀 수 없다', async () => {
    await app.pool.query(SRC, ['SRC-LEGACY-OP', 'LEGACY', ['LEGACY']]);
    await app.pool.query(SRC, ['SRC-ERP-OP', 'ERP', ['ERP']]);
    const c = await app.pool.connect();
    try {
      await c.query('begin');
      await c.query("insert into catalog.reserved_system_codes (code, name, purged_at, purged_by) values ('LEGACY', '구 민원관리', '2026-11-30T00:00:00Z', 'tadm')");
      await c.query("delete from catalog.systems where code = 'LEGACY'");
      await c.query('commit');
    } finally { c.release(); }
    const rows = (await app.pool.query<{ id: string; sys_name_snapshot: string | null; archived_at: Date | null }>('select id, sys_name_snapshot, archived_at from dbcat.sources order by id')).rows;
    expect(rows.map((r) => [r.id, r.sys_name_snapshot, r.archived_at?.toISOString() ?? null])).toEqual([
      ['SRC-ERP-OP', null, null],
      ['SRC-LEGACY-OP', '구 민원관리', '2026-11-30T00:00:00.000Z'],
    ]);
    // 한 번 적은 사본은 앱 · 소유 계정 모두 바꾸지 못한다(sources_fixed)
    expect(await pgErr(app.pool.query("update dbcat.sources set sys_name_snapshot = '다른 이름' where id = 'SRC-LEGACY-OP'"))).toBe('23514 sources_fixed');
    expect(await pgErr(owner.pool.query("update dbcat.sources set archived_at = null, sys_name_snapshot = null where id = 'SRC-LEGACY-OP'"))).toBe('23514 sources_fixed');
    // 보관 원천도 다른 바꿀 칸(상태)은 그대로 — 사본만 고정
    expect(await pgErr(app.pool.query("update dbcat.sources set status = 'stopped' where id = 'SRC-LEGACY-OP'"))).toBe('ok');
  });

  it('[TP5208-03] 판 형식 — DDL 판은 method ddl · fmt ddl, 파일 판은 v1(snapshots_fmt_ck) · 모르는 형식 거절', async () => {
    const snap = (id: string, method: string, fmt: string) => app.pool.query(
      "insert into dbcat.snapshots (id, source_id, seq, method, fmt, fingerprint, files, counts) values ($1, 'SRC-ERP-OP', $2, $3, $4, 'fp', '[]', '{}')",
      [id, Number(id.split('-').at(-1)), method, fmt],
    );
    expect(await pgErr(snap('CAT-ERP-OP-1', 'ddl', 'ddl'))).toBe('ok');
    expect(await pgErr(snap('CAT-ERP-OP-2', 'file', 'v1'))).toBe('ok');
    expect(await pgErr(snap('CAT-ERP-OP-3', 'ddl', 'v1'))).toBe('23514 snapshots_fmt_ck');
    expect(await pgErr(snap('CAT-ERP-OP-4', 'file', 'ddl'))).toBe('23514 snapshots_fmt_ck');
    expect(await pgErr(snap('CAT-ERP-OP-5', 'file', 'v2'))).toBe('23514 snapshots_fmt_ck');
    // 기본값은 파일 판(file · v1)
    expect((await app.pool.query("insert into dbcat.snapshots (id, source_id, seq, fingerprint, files, counts) values ('CAT-ERP-OP-6', 'SRC-ERP-OP', 6, 'fp', '[]', '{}') returning method, fmt")).rows).toEqual([{ method: 'file', fmt: 'v1' }]);
  });

  it('[C3-6] 사본은 이름 · 날짜가 함께 있거나 함께 없다(sources_arch_ck) · 빈 이름 거절 · 앱 계정 권한은 두 칸 UPDATE', async () => {
    expect(await pgErr(owner.pool.query("update dbcat.sources set sys_name_snapshot = '전사자원' where id = 'SRC-ERP-OP'"))).toBe('23514 sources_arch_ck');
    expect(await pgErr(owner.pool.query("update dbcat.sources set sys_name_snapshot = '  ', archived_at = now() where id = 'SRC-ERP-OP'"))).toBe('23514 sources_arch_ck');
    const g = (await owner.pool.query(`select
      has_column_privilege('neodb_app', 'dbcat.sources', 'sys_name_snapshot', 'UPDATE') as app_name,
      has_column_privilege('neodb_app', 'dbcat.sources', 'archived_at', 'UPDATE') as app_at,
      has_column_privilege('neodb_ro', 'dbcat.sources', 'archived_at', 'SELECT') as ro_at,
      has_column_privilege('neodb_ro', 'dbcat.sources', 'archived_at', 'UPDATE') as ro_upd,
      has_function_privilege('neodb_app', 'dbcat.source_archive()', 'EXECUTE') as app_exec`)).rows[0];
    expect(g).toEqual({ app_name: true, app_at: true, ro_at: true, ro_upd: false, app_exec: false });
  });
});
