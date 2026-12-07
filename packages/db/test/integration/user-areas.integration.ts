import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, loadUserAreas, replaceUserAreas, type Db } from '../../src/index.js';
import { ownerPreflight } from '../../src/roles.js';
import type { Pool } from 'pg';
import { ensureArea } from './snapshot-fixture.js';

// T-P2-605a — 할당 업무 영역 저장(iam.user_areas) · 이력 act attach_final · biz_unassigned(마이그레이션 0010) 통합 시험.
// 근거: FB-7 §5(user_areas는 구현 때 계약 담당이) · F-438(자기 승인 이력 act) · 0002 iam 권한 꼴.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    return `${x.code ?? x.cause?.code ?? 'unknown'} ${x.constraint ?? x.cause?.constraint ?? ''}`.trim();
  }
  return 'ok';
}

describe('iam.user_areas · doc_history 서버 이력 act(0010)', () => {
  let pg: RolePg;
  let su: Conn;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;
  let hr: string;
  let fi: string;

  const addUser = (id: string) =>
    app.pool.query(`insert into iam.users (id, name, mail) values ($1, $1, $1 || '@ua.test')`, [id]);

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    su = createDb(pg.superUri(), 1);
    app = createDb(pg.uri('neodb_app'), 2);
    ro = createDb(pg.uri('neodb_ro'), 1);
    hr = await ensureArea(owner.pool, { system: 'ERP', area: '인사관리' });
    fi = await ensureArea(owner.pool, { system: 'ERP', area: '회계' });
    for (const id of ['ua1', 'ua2', 'ua3']) await addUser(id);
  });
  afterAll(async () => {
    for (const c of [su, owner, app, ro]) await c?.pool.end();
    await pg?.container.stop();
  });

  it('[FB-7] 0000 ~ 0010 적용 — iam.user_areas 표 · 칸 · 기본 키 · 색인 · 외래 키(사용자 CASCADE · 영역 NO ACTION) · neodb_owner 소유 · 사전 점검 통과', async () => {
    const cols = await su.pool.query<{ c: string; t: string; n: string; d: string | null }>(
      `select column_name as c, data_type as t, is_nullable as n, column_default as d from information_schema.columns
        where table_schema = 'iam' and table_name = 'user_areas' order by ordinal_position`);
    expect(cols.rows.map((r) => `${r.c} ${r.t} ${r.n}`)).toEqual(['user_id text NO', 'area_id uuid NO', 'by text NO', 'at timestamp with time zone NO']);
    expect(cols.rows[3]!.d).toBe('now()');
    const cons = await su.pool.query<{ n: string; def: string }>(
      `select conname as n, pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'iam.user_areas'::regclass and contype in ('p', 'f') order by conname`);
    expect(cons.rows.map((r) => r.n)).toEqual(['user_areas_area_id_areas_id_fk', 'user_areas_user_id_area_id_pk', 'user_areas_user_id_users_id_fk']);
    expect(cons.rows.find((r) => r.n === 'user_areas_user_id_area_id_pk')!.def).toBe('PRIMARY KEY (user_id, area_id)');
    expect(cons.rows.find((r) => r.n === 'user_areas_user_id_users_id_fk')!.def).toMatch(/REFERENCES iam\.users\(id\) ON DELETE CASCADE/);
    expect(cons.rows.find((r) => r.n === 'user_areas_area_id_areas_id_fk')!.def).not.toMatch(/ON DELETE/);
    const ix = await su.pool.query<{ i: string }>(`select indexname as i from pg_indexes where schemaname = 'iam' and tablename = 'user_areas' order by 1`);
    expect(ix.rows.map((r) => r.i)).toEqual(['user_areas_area_idx', 'user_areas_user_id_area_id_pk']);
    const own = await su.pool.query<{ o: string }>(`select pg_get_userbyid(relowner) as o from pg_class where oid = 'iam.user_areas'::regclass`);
    expect(own.rows[0]!.o).toBe('neodb_owner');
    await expect(ownerPreflight(owner.pool)).resolves.not.toThrow();
  });

  it('[FB-7] 할당 넣기 — 같은 (사용자, 영역) 중복 23505 · 없는 사용자 · 없는 영역 23503', async () => {
    await app.pool.query(`insert into iam.user_areas (user_id, area_id, by) values ('ua1', $1, 'tadm')`, [hr]);
    expect(await pgErr(app.pool.query(`insert into iam.user_areas (user_id, area_id, by) values ('ua1', $1, 'tadm')`, [hr]))).toBe('23505 user_areas_user_id_area_id_pk');
    expect(await pgErr(app.pool.query(`insert into iam.user_areas (user_id, area_id, by) values ('nobody', $1, 'tadm')`, [hr]))).toBe('23503 user_areas_user_id_users_id_fk');
    expect(await pgErr(app.pool.query(`insert into iam.user_areas (user_id, area_id, by) values ('ua1', '00000000-0000-0000-0000-000000000000', 'tadm')`))).toBe('23503 user_areas_area_id_areas_id_fk');
    expect(await pgErr(app.pool.query(`insert into iam.user_areas (user_id, area_id) values ('ua2', $1)`, [hr]))).toBe('23502');
  });

  it('[FB-7] 사용자를 지우면 할당 행도 함께 지워진다 · 영역은 할당이 있으면 지울 수 없다(숨김은 deleted_at)', async () => {
    await addUser('ua9');
    await app.pool.query(`insert into iam.user_areas (user_id, area_id, by) values ('ua9', $1, 'tadm'), ('ua9', $2, 'tadm')`, [hr, fi]);
    await app.pool.query(`delete from iam.users where id = 'ua9'`);
    const n = await app.pool.query<{ n: number }>(`select count(*)::int as n from iam.user_areas where user_id = 'ua9'`);
    expect(n.rows[0]!.n).toBe(0);
    expect(await pgErr(owner.pool.query(`delete from catalog.areas where id = $1`, [hr]))).toMatch(/^23503/);
  });

  it('[FB-7] DB 권한 — neodb_app SELECT · INSERT · DELETE(UPDATE 없음 42501) · neodb_ro 읽기만', async () => {
    const { rows } = await su.pool.query<Record<string, boolean>>(
      `select has_table_privilege('neodb_app', 'iam.user_areas', 'SELECT') as a_sel, has_table_privilege('neodb_app', 'iam.user_areas', 'INSERT') as a_ins,
              has_table_privilege('neodb_app', 'iam.user_areas', 'DELETE') as a_del, has_table_privilege('neodb_app', 'iam.user_areas', 'UPDATE') as a_upd,
              has_table_privilege('neodb_ro', 'iam.user_areas', 'SELECT') as r_sel, has_table_privilege('neodb_ro', 'iam.user_areas', 'INSERT') as r_ins,
              has_table_privilege('neodb_ro', 'iam.user_areas', 'DELETE') as r_del, has_table_privilege('neodb_ro', 'iam.user_areas', 'UPDATE') as r_upd`);
    expect(rows[0]).toEqual({ a_sel: true, a_ins: true, a_del: true, a_upd: false, r_sel: true, r_ins: false, r_del: false, r_upd: false });
    expect(await pgErr(app.pool.query(`update iam.user_areas set by = 'x'`))).toBe('42501');
    expect(await pgErr(ro.pool.query(`insert into iam.user_areas (user_id, area_id, by) values ('ua3', $1, 'x')`, [hr]))).toMatch(/^(42501|25006)$/);
  });

  it('[F-438][FB-7] doc_history act — attach_final · biz_unassigned 넣기 통과 · 모르는 값 23514 doc_history_act_ck', async () => {
    await app.pool.query(`insert into appr.documents (id, type, line, req, key, why) values ('D-UA1', 'dict', '{da,final}', 'tmod', 'dict:ua1', '시험')`);
    const ins = (act: string, step = 'da') =>
      app.pool.query(`insert into appr.doc_history (doc_id, step, act, who, why) values ('D-UA1', $1, $2, 'tmulti', '')`, [step, act]);
    expect(await pgErr(ins('attach_final'))).toBe('ok');
    expect(await pgErr(ins('biz_unassigned', 'biz'))).toBe('ok');
    for (const old of ['submit', 'approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail']) expect(await pgErr(ins(old)), old).toBe('ok');
    expect(await pgErr(ins('attach'))).toBe('23514 doc_history_act_ck');
  });

  it('[FB-7] 도우미 — replaceUserAreas는 바뀐 것만 {added, removed}로 돌려주고 · loadUserAreas는 사용자별 영역 id 목록', async () => {
    const r1 = await app.db.transaction((tx) => replaceUserAreas(tx, 'ua2', [hr, fi, hr], 'tadm'));
    expect({ added: [...r1.added].sort(), removed: r1.removed }).toEqual({ added: [hr, fi].sort(), removed: [] });
    const r2 = await app.db.transaction((tx) => replaceUserAreas(tx, 'ua2', [fi], 'tadm2'));
    expect(r2).toEqual({ added: [], removed: [hr] });
    const r3 = await app.db.transaction((tx) => replaceUserAreas(tx, 'ua2', [fi], 'tadm3'));
    expect(r3).toEqual({ added: [], removed: [] });
    const by = await app.pool.query<{ by: string }>(`select by from iam.user_areas where user_id = 'ua2'`);
    expect(by.rows).toEqual([{ by: 'tadm' }]); // 그대로인 행은 건드리지 않는다(할당한 사람 · 때 유지)
    const all = await loadUserAreas(app.db);
    expect(all.get('ua1')).toEqual([hr]);
    expect(all.get('ua2')).toEqual([fi]);
    expect(all.has('ua3')).toBe(false);
    const some = await loadUserAreas(app.db, ['ua2', 'ua3']);
    expect([...some.keys()]).toEqual(['ua2']);
    expect((await loadUserAreas(app.db, [])).size).toBe(0);
    const r4 = await app.db.transaction((tx) => replaceUserAreas(tx, 'ua2', [], 'tadm'));
    expect(r4).toEqual({ added: [], removed: [fi] });
  });

  it('[FB-7] 도우미 — 대소문자가 섞인 같은 UUID는 같은 영역으로 본다(소문자로 맞춘 뒤 비교 — 23505 · 헛 변경 없음, TP2605a-03)', async () => {
    const r1 = await app.db.transaction((tx) => replaceUserAreas(tx, 'ua3', [hr.toUpperCase(), hr], 'tadm'));
    expect(r1).toEqual({ added: [hr], removed: [] });
    const r2 = await app.db.transaction((tx) => replaceUserAreas(tx, 'ua3', [hr.toUpperCase()], 'tadm'));
    expect(r2).toEqual({ added: [], removed: [] });
    const r3 = await app.db.transaction((tx) => replaceUserAreas(tx, 'ua3', [], 'tadm'));
    expect(r3).toEqual({ added: [], removed: [hr] });
  });
});
