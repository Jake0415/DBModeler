import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';

// T-P6-101 — 0047 업무 영역 정리 칸 · F-385(intake 묶음이 시스템 영구 삭제를 막지 않음) · F-1599 · F-1608. 0046까지 올린 DB에 기존 행을 넣고 0047을 올려 값 채우기도 본다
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
const BATCH = "insert into intake.batches (id, kind, system_code, area_name, status, by, file_name, file_key, file_sha256, file_bytes) values ($1, 'model_def', $2, '현행', 'ready', 'tmod', 'a.xlsx', $3, $4, 1)";
const batch = (sys: string) => [randomUUID(), sys, `uploads/2026/12/${SHA}.xlsx`, SHA];

describe('T-P6-101 0047 — 업무 영역 정리 · 시스템 영구 삭제 막힘 풀기', () => {
  let pg: RolePg, owner: Conn, app: Conn;
  let oldDeleted: string, oldOff: string;
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    // 0046까지 올린 뒤 예전 모양 행(삭제했는데 off false · 예정일 없음, 사용 중지인데 시각 없음)을 넣는다
    const all = readMigrationFiles({ migrationsFolder: migrations });
    expect(all.length).toBe(48);
    await owner.pool.query('create schema if not exists drizzle');
    for (const m of all.slice(0, 47)) for (const s of m.sql) if (s.trim()) await owner.pool.query(s);
    await owner.pool.query("insert into iam.users (id, name, mail) values ('tmod', '모델러', 'tmod@example.test'), ('tadm', '관리자', 'tadm@example.test')");
    await owner.pool.query("insert into catalog.naming_templates (id, ver, table_pattern, pk_pattern, fk_pattern, index_pattern, created_by) values ('default', 1, 'TB_%(EntityStdName)', 'x', 'y', 'z', 'tadm') on conflict do nothing");
    await owner.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ('ERP', '전사자원', 'Oracle', 'ERP'), ('OLD', '옛시스템', 'Oracle', 'OLD')");
    oldDeleted = (await owner.pool.query<{ id: string }>("insert into catalog.areas (system_code, name, deleted_at, deleted_by) values ('ERP', '지운영역', '2026-12-01T03:00:00Z', 'tadm') returning id")).rows[0]!.id;
    oldOff = (await owner.pool.query<{ id: string }>("insert into catalog.areas (system_code, name, off, created_at) values ('ERP', '멈춘영역', true, '2026-11-01T00:00:00Z') returning id")).rows[0]!.id;
    await owner.pool.query(BATCH, batch('OLD'));
    // 0047을 그대로 올린다(drizzle 기록 포함 — 이미 적용한 0000 ~ 0046은 기록이 없어 처음부터 다시 돌지 않게 기록을 채운다)
    await owner.pool.query('create table if not exists drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)');
    for (const m of all.slice(0, 47)) await owner.pool.query('insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)', [m.hash, m.folderMillis]);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
  });
  afterAll(async () => {
    await app?.pool.end();
    await owner?.pool.end();
    await pg?.container.stop();
  });

  it('[BH-system-067] 기존 행을 제약에 맞게 채운다 — 삭제 행은 off · 시각 · 예정일(삭제 KST 날짜 + 30일 00:00 KST), 사용 중지 행은 시각', async () => {
    const r = await app.pool.query<{ id: string; off: boolean; off_at: Date; off_by: string | null; purge_at: Date | null }>('select id, off, off_at, off_by, purge_at from catalog.areas where id = any($1)', [[oldDeleted, oldOff]]);
    const d = r.rows.find((x) => x.id === oldDeleted)!;
    expect(d).toMatchObject({ off: true, off_by: 'tadm' });
    expect(d.off_at.toISOString()).toBe('2026-12-01T03:00:00.000Z');
    expect(d.purge_at!.toISOString()).toBe('2026-12-30T15:00:00.000Z');
    const o = r.rows.find((x) => x.id === oldOff)!;
    expect(o).toMatchObject({ off: true, off_by: null, purge_at: null });
    expect(o.off_at.toISOString()).toBe('2026-11-01T00:00:00.000Z');
  });

  it('[BH-system-045 · 067] 앱 계정 — 사용 중지 · 삭제 · 다시 사용 · 되살리기는 제약 안에서, 어긋난 모양은 거절', async () => {
    const id = (await app.pool.query<{ id: string }>("insert into catalog.areas (system_code, name) values ('ERP', '인사') returning id")).rows[0]!.id;
    const upd = (set: string) => app.pool.query(`update catalog.areas set ${set} where id = $1`, [id]);
    expect(await pgErr(upd('off = true'))).toBe('23514 areas_off_ck');
    expect(await pgErr(upd("off = true, off_at = now(), off_by = 'tadm', off_why = 'x'"))).toBe('ok');
    expect(await pgErr(upd(`off_why = '${'가'.repeat(1001)}'`))).toBe('23514 areas_off_why_ck');
    expect(await pgErr(upd('off = false, off_at = null, off_by = null, off_why = null'))).toBe('ok');
    expect(await pgErr(upd("deleted_at = now(), deleted_by = 'tadm'"))).toBe('23514 areas_deleted_ck');
    expect(await pgErr(upd("off = true, off_at = now(), off_by = 'tadm', deleted_at = now(), deleted_by = 'tadm'"))).toBe('23514 areas_deleted_ck');
    expect(await pgErr(upd("off = true, off_at = now(), off_by = 'tadm', deleted_at = now(), deleted_by = 'tadm', purge_at = now() + interval '30 days'"))).toBe('ok');
    expect(await pgErr(upd('off = false, off_at = null, off_by = null, deleted_at = null, deleted_by = null, purge_at = null'))).toBe('ok');
  });

  it('[BH-system-039] 복제 원본 — 원본을 영구 삭제하면 복제본의 copied_from은 null(복제본은 남는다)', async () => {
    const src = (await app.pool.query<{ id: string }>("insert into catalog.areas (system_code, name) values ('ERP', '원본') returning id")).rows[0]!.id;
    const cp = (await app.pool.query<{ id: string }>("insert into catalog.areas (system_code, name, copied_from) values ('OLD', '원본', $1) returning id", [src])).rows[0]!.id;
    expect(await pgErr(app.pool.query("insert into catalog.areas (system_code, name, copied_from) values ('ERP', '고아', $1)", [randomUUID()]))).toBe('23503 areas_copied_from_areas_id_fk');
    await app.pool.query('delete from catalog.areas where id = $1', [src]);
    expect((await app.pool.query('select copied_from from catalog.areas where id = $1', [cp])).rows).toEqual([{ copied_from: null }]);
  });

  it('[F-385] 보존 중 intake 묶음이 있어도 시스템을 영구 삭제할 수 있다 — 묶음은 원래 코드로 남고, 없는 시스템으로 넣기 · 바꾸기는 23503 batches_system_fk', async () => {
    await app.pool.query("delete from catalog.areas where system_code = 'OLD'");
    expect(await pgErr(app.pool.query("delete from catalog.systems where code = 'OLD'"))).toBe('ok');
    expect((await app.pool.query("select count(*)::int n from intake.batches where system_code = 'OLD'")).rows[0]).toEqual({ n: 1 });
    expect(await pgErr(app.pool.query(BATCH, batch('OLD')))).toBe('23503 batches_system_fk');
    expect(await pgErr(app.pool.query(BATCH, batch('ERP')))).toBe('ok');
    expect(await pgErr(app.pool.query("update intake.batches set system_code = 'NOPE' where system_code = 'ERP'"))).toBe('23503 batches_system_fk');
    // 코드를 바꾸지 않는 갱신(상태 · 진행)은 시스템이 없어도 된다 — 남은 묶음 정리
    expect(await pgErr(app.pool.query("update intake.batches set status = 'failed', error_code = 'NOT_FOUND' where system_code = 'OLD'"))).toBe('ok');
  });

  it('[F-1599] 역할 요청 거절 사유는 선택 — null 거절은 통과, 빈 글 · 공백만은 거절', async () => {
    const ins = (why: string | null) => app.pool.query(
      "insert into org.admin_requests (no, kind, status, requester, target, title, why, before, after, until, decided_at, decided_by, reject_why) values ($1, 'role_grant', 'no', 'tmod', 'tmod', '역할 요청', '필요', '{}', '{}', now() + interval '7 days', now(), 'tadm', $2)",
      [`AR-${randomUUID().slice(0, 8)}`, why],
    );
    expect(await pgErr(ins(null))).toBe('ok');
    expect(await pgErr(ins('중복 요청'))).toBe('ok');
    expect(await pgErr(ins(''))).toBe('23514 admin_requests_reject_ck');
    expect(await pgErr(ins('  '))).toBe('23514 admin_requests_reject_ck');
  });

  it('[F-1608] 시점 종류 before_move를 넣을 수 있다 — 모르는 종류는 거절', async () => {
    const ck = await owner.pool.query<{ def: string }>("select pg_get_constraintdef(oid) def from pg_constraint where conname = 'ydoc_checkpoints_kind_ck'");
    expect(ck.rows[0]!.def).toContain("'before_move'");
    expect(ck.rows[0]!.def).not.toContain("'before_purge'");
  });
});
