import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { readdirSync, readFileSync } from 'node:fs';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { seedFixtures } from '../../src/test-accounts.js';
import { USER_DELETE_RESTRICT_FKS } from '@neodb/domain';

// T-P5-001 — 0042 계정 중지 사유 칸(F-1507) · 계정 삭제 계약이 기대는 권한 · 선택 시드(F-1275 이전 확정본 · F-1499 두 번째 관리자)
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return [x.code ?? 'unknown', x.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}
const USER = "insert into iam.users (id, name, mail, status) values";

describe('T-P5-001 iam 0042 · 선택 시드', () => {
  let pg: RolePg, owner: Conn, app: Conn;
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
  });
  afterAll(async () => {
    await app?.pool.end();
    await owner?.pool.end();
    await pg?.container.stop();
  });

  it('[F-1507] 0042는 칸 · 제약 추가만 — 데이터를 지우거나 바꾸는 문(DELETE · DROP · UPDATE · TRUNCATE)이 없다', () => {
    const f = readdirSync(migrations).find((n) => n.startsWith('0042_'));
    expect(f).toBeDefined();
    const sql = readFileSync(`${migrations}/${f}`, 'utf8');
    expect(sql).toMatch(/ADD COLUMN "stop_why" text/);
    expect(sql).not.toMatch(/\b(DELETE FROM|DROP TABLE|DROP COLUMN|TRUNCATE|UPDATE "iam")/i);
  });

  it('[F-1507][BH-settings-137] 중지 사유 · 때 · 한 사람을 앱 계정이 쓰고 비운다 — 사유는 1 ~ 200자(빈 글 · 공백만 거절), 예전 중지 행(사유 없음)도 그대로 된다', async () => {
    await app.pool.query(`${USER} ('p5u1', '중지 시험', 'p5u1@x.kr', 'active'), ('p5old', '예전 중지', 'p5old@x.kr', 'stopped')`);
    await app.pool.query("update iam.users set status = 'stopped', stop_why = '퇴사', stopped_at = now(), stopped_by = 'tadm', sess_rev = sess_rev + 1 where id = 'p5u1'");
    expect((await app.pool.query("select status, stop_why, stopped_by from iam.users where id = 'p5u1'")).rows[0]).toEqual({ status: 'stopped', stop_why: '퇴사', stopped_by: 'tadm' });
    expect((await app.pool.query("select stop_why from iam.users where id = 'p5old'")).rows[0]).toEqual({ stop_why: null });
    expect(await pgErr(app.pool.query("update iam.users set stop_why = '   ' where id = 'p5u1'"))).toBe('23514 users_stop_why_ck');
    expect(await pgErr(app.pool.query(`update iam.users set stop_why = '${'가'.repeat(201)}' where id = 'p5u1'`))).toBe('23514 users_stop_why_ck');
    await app.pool.query("update iam.users set status = 'active', stop_why = null, stopped_at = null, stopped_by = null where id = 'p5u1'");
    expect((await app.pool.query("select status, stop_why from iam.users where id = 'p5u1'")).rows[0]).toEqual({ status: 'active', stop_why: null });
  });

  it('[BH-settings-140] 계정 삭제 — 앱 계정이 사용자 행을 지우면 역할 · 담당 · 세션이 함께 지워지고, ID 예약(reserved_ids)을 남긴다', async () => {
    await app.pool.query(`${USER} ('p5del', '삭제 시험', 'p5del@x.kr', 'active')`);
    await app.pool.query("insert into iam.user_roles (user_id, role) values ('p5del', 'modeler')");
    await app.pool.query("insert into iam.user_systems (user_id, system_code) values ('p5del', 'ERP')");
    await app.pool.query("delete from iam.users where id = 'p5del'");
    await app.pool.query("insert into iam.reserved_ids (id) values ('p5del')");
    const left = await app.pool.query("select (select count(*) from iam.user_roles where user_id = 'p5del')::int r, (select count(*) from iam.user_systems where user_id = 'p5del')::int s, (select count(*) from iam.reserved_ids where id = 'p5del')::int k");
    expect(left.rows[0]).toEqual({ r: 0, s: 0, k: 1 });
    // 감사는 지울 수 없다(추가만)
    expect(await pgErr(app.pool.query("delete from audit.events where actor_id = 'p5del'"))).toBe('42501');
  });

  it('[BH-settings-130][BH-settings-138][TP5001-02] 사용자 행 삭제를 막는 FK(ON DELETE 없음) 전부 = domain USER_DELETE_RESTRICT_FKS — has_history 셈이 실제 삭제 거절(23503)과 같다', async () => {
    const fks = await owner.pool.query(
      "select c.conname, n.nspname || '.' || r.relname tbl, a.attname col from pg_constraint c join pg_class r on r.oid = c.conrelid join pg_namespace n on n.oid = r.relnamespace join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1] where c.contype = 'f' and c.confrelid = 'iam.users'::regclass and c.confdeltype in ('a', 'r') order by 1",
    );
    expect(fks.rows).toEqual([...USER_DELETE_RESTRICT_FKS].sort((x, y) => x.constraint.localeCompare(y.constraint)).map((f) => ({ conname: f.constraint, tbl: f.table, col: f.column })));
    // 표 하나(기준본)만 있어도 실제 삭제는 그 FK로 거절된다
    await app.pool.query(`${USER} ('p5bl', '기준본 시험', 'p5bl@x.kr', 'active')`);
    await owner.pool.query("insert into intake.dict_baselines (id, kind, by, file_name) values ('BL-20261215-0001', 'word', 'p5bl', 'w.xlsx')");
    expect(await pgErr(app.pool.query("delete from iam.users where id = 'p5bl'"))).toBe('23503 dict_baselines_by_fk');
  });

  it('[F-1499][F-1275] 선택 시드 — admin2: 두 번째 Admin(담당 시스템 있음) · legacy: 결재 문서 없는 확정본 v1 · v2(다음 버전이 확정돼도 남음). 다시 돌려도 같다', async () => {
    const url = pg.uri('neodb_owner');
    const first = await seedFixtures({ url, password: 'p5-fixture-pass-1', fixtures: ['admin2', 'legacy'], assertTarget: () => {} });
    expect(first).toEqual(['admin2', 'legacy']);
    const again = await seedFixtures({ url, password: 'p5-fixture-pass-1', fixtures: ['admin2', 'legacy'], assertTarget: () => {} });
    expect(again).toEqual(['admin2', 'legacy']);
    const adm = await owner.pool.query("select u.id, u.status, array(select role from iam.user_roles r where r.user_id = u.id) roles, array(select system_code from iam.user_systems s where s.user_id = u.id) systems from iam.users u where u.id = 'tadm2'");
    expect(adm.rows).toEqual([{ id: 'tadm2', status: 'active', roles: ['admin'], systems: ['전체'] }]);
    const vers = await owner.pool.query(
      "select v.ver, v.state, s.origin, (select count(*) from appr.documents d where d.snapshot_id = s.id)::int docs from model.model_versions v join catalog.areas a on a.id = v.area_id join model.snapshots s on s.id = v.snapshot_id where a.system_code = 'LEGACY' order by v.ver",
    );
    expect(vers.rows).toEqual([{ ver: 1, state: 'confirmed', origin: 'legacy', docs: 0 }, { ver: 2, state: 'confirmed', origin: 'legacy', docs: 0 }]);
    expect(await seedFixtures({ url, password: 'p5-fixture-pass-1', fixtures: ['nope' as 'admin2'], assertTarget: () => {} }).catch((e: Error) => e.message)).toMatch(/모르는 선택 시드/);
  });
});
