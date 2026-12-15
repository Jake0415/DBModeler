import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';

// T-P5-101 — 0043 DDL 가져오기 묶음(kind ddl · dbms) · 엔터티 영역 이동 변경 묶음(kind move). 앱 계정으로 넣고 검사 제약을 본다
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };
const SHA = 'a'.repeat(64);

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return [x.code ?? 'unknown', x.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}
const BATCH = 'insert into intake.batches (id, kind, system_code, area_name, status, by, file_name, file_key, file_sha256, file_bytes, dbms) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)';
const batch = (kind: string, dbms: string | null) => [randomUUID(), kind, 'ERP', '현행 DB', 'ready', 'tmod', 'hr.sql', `uploads/2026/12/${SHA}.sql`, SHA, 118, dbms];

describe('T-P5-101 0043 — DDL 묶음 · 영역 이동 묶음', () => {
  let pg: RolePg, owner: Conn, app: Conn, area: string;
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
    await owner.pool.query("insert into iam.users (id, name, mail) values ('tmod', '모델러', 'tmod@example.test')");
    await owner.pool.query("insert into catalog.naming_templates (id, ver, table_pattern, pk_pattern, fk_pattern, index_pattern, created_by) values ('default', 1, 'TB_%(EntityStdName)', 'x', 'y', 'z', 'tadm') on conflict do nothing");
    await app.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ('ERP', '전사자원', 'Oracle', 'ERP')");
    area = (await app.pool.query<{ id: string }>("insert into catalog.areas (system_code, name) values ('ERP', '인사') returning id")).rows[0]!.id;
  });
  afterAll(async () => {
    await app?.pool.end();
    await owner?.pool.end();
    await pg?.container.stop();
  });

  it('[RV-R03] 앱 계정이 kind ddl 묶음을 방언과 함께 넣는다 — 방언 없는 ddl · 모르는 방언은 거절, 엑셀 묶음은 방언 없이 그대로', async () => {
    expect(await pgErr(app.pool.query(BATCH, batch('ddl', 'Tibero')))).toBe('ok');
    expect(await pgErr(app.pool.query(BATCH, batch('ddl', null)))).toBe('23514 batches_dbms_ck');
    expect(await pgErr(app.pool.query(BATCH, batch('ddl', 'MSSQL')))).toBe('23514 batches_dbms_ck');
    expect(await pgErr(app.pool.query(BATCH, batch('model_def', null)))).toBe('ok');
    expect(await pgErr(app.pool.query(BATCH, batch('csv', null)))).toBe('23514 batches_kind_ck');
    const r = await app.pool.query("select kind, dbms from intake.batches order by kind");
    expect(r.rows).toEqual([{ kind: 'ddl', dbms: 'Tibero' }, { kind: 'model_def', dbms: null }]);
  });

  it('[ERD-06] 변경 묶음 kind move를 원본 · 대상 영역에 넣는다(없는 종류는 거절)', async () => {
    const to = (await app.pool.query<{ id: string }>("insert into catalog.areas (system_code, name) values ('ERP', '주문') returning id")).rows[0]!.id;
    for (const a of [area, to]) expect(await pgErr(app.pool.query("insert into model.change_batches (id, area_id, ver, kind, by, seq_from, created_ids) values ($1, $2, 1, 'move', 'tmod', 1, '{e_ord01}')", [randomUUID(), a]))).toBe('ok');
    expect(await pgErr(app.pool.query("insert into model.change_batches (id, area_id, ver, kind, by, seq_from) values ($1, $2, 1, 'teleport', 'tmod', 1)", [randomUUID(), area]))).toBe('23514 change_batches_kind_ck');
    expect((await app.pool.query("select count(*)::int n from model.change_batches where kind = 'move'")).rows[0]).toEqual({ n: 2 });
  });
});
