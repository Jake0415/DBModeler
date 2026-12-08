import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { ensureArea, hashOf } from './snapshot-fixture.js';

// T-P2-602a 마이그레이션 0011 — ① model.snapshots.check_ver(검수 기준 판) ② F-379 묶음 외래 키 복합 참조. 소유 계정으로 0000 ~ 0011 적용, 앱 계정으로 쓴다.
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

describe('스냅샷 검수 기준 판 · 묶음 복합 참조(0011)', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let su: Conn;
  let areaA: string;
  let areaB: string;

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 3);
    su = createDb(pg.superUri(), 1);
    areaA = await ensureArea(app.pool, { system: 'CV' });
    areaB = await ensureArea(app.pool, { system: 'CV' });
  }, 180_000);

  afterAll(async () => {
    await Promise.all([owner?.pool.end(), app?.pool.end(), su?.pool.end()]);
    await pg?.container.stop();
  });

  const ins = (o: { origin?: string; checkVer?: number | null; area?: string }) =>
    app.pool.query(
      "insert into model.snapshots (area_id, ver, hash, body, seq, by, origin, check_ver) values ($1, 1, $2, '{}', 1, 'tmod', $3, $4) returning id",
      [o.area ?? areaA, hashOf(randomUUID()), o.origin ?? 'submit', o.checkVer ?? null],
    );

  it('[F-379][ARCH-13.3] 0000 ~ 0011 적용(0012 이후가 더해져도 맞게) · check_ver 칸은 integer null 허용', async () => {
    const j = await su.pool.query<{ n: number }>('select count(*)::int n from drizzle.__drizzle_migrations');
    expect(j.rows[0]!.n).toBeGreaterThanOrEqual(12);
    const c = await su.pool.query("select data_type, is_nullable from information_schema.columns where table_schema = 'model' and table_name = 'snapshots' and column_name = 'check_ver'");
    expect(c.rows).toEqual([{ data_type: 'integer', is_nullable: 'YES' }]);
  });

  it('[ARCH-13.3] check_ver 제약 — submit은 1 이상 필수(23514 snapshots_check_ver_ck) · legacy는 null 허용 · 0 · 음수 거부', async () => {
    expect(await pgErr(ins({ checkVer: 3 }))).toBe('ok');
    expect(await pgErr(ins({ checkVer: null }))).toBe('23514 snapshots_check_ver_ck');
    expect(await pgErr(ins({ checkVer: 0 }))).toBe('23514 snapshots_check_ver_ck');
    expect(await pgErr(ins({ origin: 'legacy', checkVer: null }))).toBe('ok');
    expect(await pgErr(ins({ origin: 'legacy', checkVer: -1 }))).toBe('23514 snapshots_check_ver_ck');
  });

  it('[ARCH-13.3] 불변 트리거 그대로 — check_ver를 나중에 채우는 UPDATE도 막힌다(23001) · 601 제약 이름 유지', async () => {
    const { rows } = await ins({ checkVer: 3 });
    const id = (rows[0] as { id: string }).id;
    expect(await pgErr(owner.pool.query('update model.snapshots set check_ver = 4 where id = $1', [id]))).toBe('23001');
    const names = await su.pool.query<{ conname: string }>(
      "select conname from pg_constraint where conname in ('snapshots_base_ck', 'snapshots_origin_ck', 'snapshots_check_ver_ck', 'documents_snapshot_legacy_guard') order by conname");
    expect(names.rows.map((r) => r.conname)).toEqual(expect.arrayContaining(['snapshots_base_ck', 'snapshots_check_ver_ck', 'snapshots_origin_ck']));
    const trg = await su.pool.query<{ n: number }>("select count(*)::int n from pg_trigger where tgname in ('snapshots_immutable', 'snapshots_no_truncate')");
    expect(trg.rows[0]!.n).toBe(2);
  });

  it('[F-379] 묶음 참조는 같은 (영역, 버전)의 묶음만 — 다른 영역 묶음을 가리키는 갱신 · 항목 변경 · 취소는 23503', async () => {
    const bA = randomUUID();
    const bB = randomUUID();
    await app.pool.query("insert into model.change_batches (id, area_id, ver, kind, by, seq_from) values ($1, $2, 1, 'import_excel', 'u1', 1), ($3, $4, 1, 'import_excel', 'u1', 1)", [bA, areaA, bB, areaB]);
    // 같은 영역 묶음 — 허용
    expect(await pgErr(app.pool.query("insert into model.ydoc_updates (area_id, ver, seq, user_id, batch_id, \"update\") values ($1, 1, 1, 'u1', $2, '\\x01')", [areaA, bA]))).toBe('ok');
    expect(await pgErr(app.pool.query("insert into model.item_changes (area_id, ver, item_key, seq, user_id, batch_id) values ($1, 1, 'e1', 1, 'u1', $2)", [areaA, bA]))).toBe('ok');
    // 다른 영역 묶음 — 거부
    expect(await pgErr(app.pool.query("insert into model.ydoc_updates (area_id, ver, seq, user_id, batch_id, \"update\") values ($1, 1, 2, 'u1', $2, '\\x02')", [areaA, bB]))).toBe('23503 ydoc_updates_batch_fk');
    expect(await pgErr(app.pool.query("insert into model.item_changes (area_id, ver, item_key, seq, user_id, batch_id) values ($1, 1, 'e2', 2, 'u1', $2)", [areaA, bB]))).toBe('23503 item_changes_batch_fk');
    expect(await pgErr(app.pool.query('update model.change_batches set undone_by = $2 where id = $1', [bA, bB]))).toBe('23503 change_batches_undone_by_fk');
    // 묶음 없음(null)은 검사하지 않는다
    expect(await pgErr(app.pool.query("insert into model.ydoc_updates (area_id, ver, seq, user_id, \"update\") values ($1, 1, 3, 'u1', '\\x03')", [areaA]))).toBe('ok');
    const uq = await su.pool.query<{ n: number }>("select count(*)::int n from pg_constraint where conname = 'change_batches_id_area_ver_uq'");
    expect(uq.rows[0]!.n).toBe(1);
  });
});
