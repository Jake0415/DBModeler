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
// 역할 요청 한 줄(역할 변경은 target = requester — admin_requests_rolechg_target_ck). 거절 · 처리면 decided_at을 채운다
const AR_INS = "insert into org.admin_requests (no, kind, status, requester, target, title, why, before, after, until, decided_at, decided_by, reject_why) values ($1, $2, $3, 'tmod', 'tmod', '역할 요청', '필요', '{}', '{}', now() + interval '7 days', now(), 'tadm', $4) returning id";
const arVals = (kind: string, status: string, why: string | null) => [`AR-${randomUUID().slice(0, 8)}`, kind, status, why];
const legacy: { grantNo?: string; rcNo?: string; grantOk?: string } = {};

describe('T-P6-101 0047 — 업무 영역 정리 · 시스템 영구 삭제 막힘 풀기', () => {
  let pg: RolePg, owner: Conn, app: Conn;
  let oldDeleted: string, oldOff: string;
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    // 0046까지 올린 뒤 예전 모양 행(삭제했는데 off false · 예정일 없음, 사용 중지인데 시각 없음)을 넣는다
    const all = readMigrationFiles({ migrationsFolder: migrations });
    // 0047까지(48개)를 앞에 두고, 뒤 번호(0048 ops 등)는 아래 migrate가 함께 올린다 — 48번째가 0047인지로 고정
    expect(all.length).toBeGreaterThanOrEqual(48);
    expect(all[47]!.sql.join('')).toContain('CREATE TRIGGER areas_delete_is_off');
    await owner.pool.query('create schema if not exists drizzle');
    for (const m of all.slice(0, 47)) for (const s of m.sql) if (s.trim()) await owner.pool.query(s);
    await owner.pool.query("insert into iam.users (id, name, mail) values ('tmod', '모델러', 'tmod@example.test'), ('tadm', '관리자', 'tadm@example.test')");
    await owner.pool.query("insert into catalog.naming_templates (id, ver, table_pattern, pk_pattern, fk_pattern, index_pattern, created_by) values ('default', 1, 'TB_%(EntityStdName)', 'x', 'y', 'z', 'tadm') on conflict do nothing");
    await owner.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ('ERP', '전사자원', 'Oracle', 'ERP'), ('OLD', '옛시스템', 'Oracle', 'OLD')");
    oldDeleted = (await owner.pool.query<{ id: string }>("insert into catalog.areas (system_code, name, deleted_at, deleted_by) values ('ERP', '지운영역', '2026-12-01T03:00:00Z', 'tadm') returning id")).rows[0]!.id;
    oldOff = (await owner.pool.query<{ id: string }>("insert into catalog.areas (system_code, name, off, created_at) values ('ERP', '멈춘영역', true, '2026-11-01T00:00:00Z') returning id")).rows[0]!.id;
    await owner.pool.query(BATCH, batch('OLD'));
    // TP6101-03: 0036 제약이 받아 주던 사유 — 공백만 있는 거절(역할 부여 · 역할 변경) · 거절 아닌 상태의 빈 글. 0047이 실패하지 않고 정리해야 한다
    legacy.grantNo = (await owner.pool.query<{ id: string }>(AR_INS, arVals('role_grant', 'no', '   '))).rows[0]!.id;
    legacy.rcNo = (await owner.pool.query<{ id: string }>(AR_INS, arVals('role_change', 'no', ' '))).rows[0]!.id;
    legacy.grantOk = (await owner.pool.query<{ id: string }>(AR_INS, arVals('role_widen', 'ok', ''))).rows[0]!.id;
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

  it('[F-1599] 역할 변경(role_change) 거절만 사유 선택 — 다른 종류의 null 거절 · 빈 글 · 공백만은 거절', async () => {
    const ins = (kind: string, status: string, why: string | null) => app.pool.query(AR_INS, arVals(kind, status, why));
    expect(await pgErr(ins('role_change', 'no', null))).toBe('ok');
    expect(await pgErr(ins('role_change', 'no', '중복 요청'))).toBe('ok');
    expect(await pgErr(ins('role_grant', 'no', '중복 요청'))).toBe('ok');
    expect(await pgErr(ins('role_grant', 'no', null))).toBe('23514 admin_requests_reject_ck');
    expect(await pgErr(ins('role_widen', 'no', null))).toBe('23514 admin_requests_reject_ck');
    for (const k of ['role_change', 'role_grant']) {
      expect(await pgErr(ins(k, 'no', ''))).toBe('23514 admin_requests_reject_ck');
      expect(await pgErr(ins(k, 'no', '  '))).toBe('23514 admin_requests_reject_ck');
    }
    expect(await pgErr(ins('role_grant', 'ok', null))).toBe('ok');
    expect(await pgErr(ins('role_grant', 'ok', ' '))).toBe('23514 admin_requests_reject_ck');
  });

  it('[F-1599] 0046의 옛 사유 정리 — 공백만 있는 역할 변경 거절은 null, 다른 종류 거절은 라벨 ‘(사유 없음)’, 거절 아닌 상태의 빈 글은 null(0047이 실패하지 않음)', async () => {
    const r = await app.pool.query<{ id: string; reject_why: string | null }>('select id, reject_why from org.admin_requests where id = any($1)', [[legacy.grantNo, legacy.rcNo, legacy.grantOk]]);
    const by = Object.fromEntries(r.rows.map((x) => [x.id, x.reject_why]));
    expect(by).toEqual({ [legacy.grantNo!]: '(사유 없음)', [legacy.rcNo!]: null, [legacy.grantOk!]: null });
  });

  it('[TP6101-02] 기존 새 영역 가져오기 취소 쓰기(deleted_at · deleted_by · purge_at만, off는 그대로)가 0047 뒤에도 성공 — 삭제는 사용 중지를 겸한다', async () => {
    const id = (await app.pool.query<{ id: string }>("insert into catalog.areas (system_code, name) values ('ERP', '가져오기취소') returning id")).rows[0]!.id;
    // apps/api model-imports.service.ts 영역째 취소와 같은 문장
    expect(await pgErr(app.pool.query("update catalog.areas set deleted_at = now(), deleted_by = 'tmod', purge_at = now() + interval '30 days', rev = rev + 1 where id = $1", [id]))).toBe('ok');
    const [row] = (await app.pool.query<{ off: boolean; off_at: Date; off_by: string; deleted_at: Date }>('select off, off_at, off_by, deleted_at from catalog.areas where id = $1', [id])).rows;
    expect(row).toMatchObject({ off: true, off_by: 'tmod' });
    expect(row!.off_at.toISOString()).toBe(row!.deleted_at.toISOString());
    // 새로 넣을 때도 같다(삭제 상태로 넣기)
    expect(await pgErr(app.pool.query("insert into catalog.areas (system_code, name, deleted_at, deleted_by, purge_at) values ('ERP', '삭제로넣기', now(), 'tmod', now())"))).toBe('ok');
  });

  it('[F-385 · TP6101-01] 보존 묶음이 남은 코드는 새 시스템에 다시 쓸 수 없다 — 등록 · 코드 바꾸기 23505 systems_code_batch_kept, 묶음이 있는 시스템의 코드 바꾸기 23503', async () => {
    // OLD는 위 시험에서 영구 삭제했고 묶음이 남아 있다
    const sys = (code: string) => app.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ($1, $2, 'Oracle', $1)", [code, `새${code}`]);
    expect(await pgErr(sys('OLD'))).toBe('23505 systems_code_batch_kept');
    expect(await pgErr(sys('NEW'))).toBe('ok');
    expect(await pgErr(app.pool.query("update catalog.systems set code = 'OLD' where code = 'NEW'"))).toBe('23505 systems_code_batch_kept');
    // 묶음이 있는 시스템(ERP)의 코드를 바꾸면 묶음이 고아가 된다 — 예전 NO ACTION 외래 키와 같은 거절
    expect(await pgErr(app.pool.query("update catalog.systems set code = 'ERP2' where code = 'ERP'"))).toBe('23503 batches_system_fk');
    // 같은 코드 그대로의 갱신(이름 등)은 된다
    expect(await pgErr(app.pool.query("update catalog.systems set name = '전사자원2' where code = 'ERP'"))).toBe('ok');
    // 묶음이 모두 정리되면(보관 기한 정리 — 소유자) 코드를 다시 쓸 수 있다
    await owner.pool.query("delete from intake.batches where system_code = 'OLD'");
    expect(await pgErr(sys('OLD'))).toBe('ok');
  });

  describe('시스템 코드 잠금의 격리 수준', () => {
    const source = batch('ERP');
    beforeAll(async () => {
      await app.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ('ISO', '격리', 'Oracle', 'ISO')");
      await app.pool.query(BATCH, source);
    });

    for (const level of ['read uncommitted', 'repeatable read', 'serializable']) {
      it.each([
        { op: '묶음 넣기', sql: BATCH, args: batch('ISO') },
        { op: '묶음 코드 변경', sql: "update intake.batches set system_code = 'ISO' where id = $1", args: [source[0]] },
        { op: '시스템 등록', sql: "insert into catalog.systems (code, name, dbms, schema_name) values ('ISO2', '신규', 'Oracle', 'ISO2')" },
        { op: '시스템 코드 변경', sql: "update catalog.systems set code = 'ISO2' where code = 'ISO'" },
        { op: '시스템 영구 삭제', sql: "delete from catalog.systems where code = 'ISO'" },
      ])(`[TP6101-RR2-01] ${level}에서 $op 거절`, async ({ sql, args }) => {
        const c = await app.pool.connect();
        try {
          await c.query(`begin isolation level ${level}`);
          await expect(c.query(sql, args)).rejects.toMatchObject({
            code: '55000', message: '시스템 코드 · 가져오기 묶음 쓰기는 READ COMMITTED에서만 합니다',
          });
        } finally {
          await c.query('rollback');
          c.release();
        }
      });
    }
  });

  it('[TP6101-RR1-01][F-1778] 겹친 트랜잭션 — 묶음 넣기가 커밋 전이어도 같은 코드의 시스템 등록 · 코드 바꾸기 · 영구 삭제와 직렬화된다(반대 순서 포함)', async () => {
    await owner.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ('RA', '경합A', 'Oracle', 'RA'), ('RB', '경합B', 'Oracle', 'RB'), ('RC', '경합C', 'Oracle', 'RC'), ('RD', '경합D', 'Oracle', 'RD')");
    type Q = [string, unknown[]?];
    // 후발 연결이 선행 연결의 권고 잠금을 기다리는 것을 확인한 뒤 선행 트랜잭션을 커밋한다.
    const overlap = async (first: Q[], second: Q[]): Promise<string> => {
      const c1 = await app.pool.connect();
      const c2 = await app.pool.connect();
      try {
        await c1.query('begin isolation level read committed');
        for (const [s, p] of first) await c1.query(s, p);
        await c2.query('begin isolation level read committed');
        const { pid } = (await c2.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!;
        const late = (async () => { for (const [s, p] of second) await c2.query(s, p); })();
        const res = pgErr(late);
        await expect.poll(async () => (await c1.query(
          "select 1 from pg_locks where pid = $1 and locktype = 'advisory' and not granted and pg_backend_pid() = any(pg_blocking_pids(pid))",
          [pid],
        )).rowCount, { timeout: 5000 }).toBe(1);
        await c1.query('commit');
        const out = await res;
        await c2.query(out === 'ok' ? 'commit' : 'rollback');
        return out;
      } finally {
        // 대기 확인이 실패해도 열린 트랜잭션을 풀에 돌려보내지 않는다.
        c1.release(true);
        c2.release(true);
      }
    };
    const newSys = (code: string): Q => ["insert into catalog.systems (code, name, dbms, schema_name) values ($1, '새시스템', 'Oracle', $1)", [code]];
    // 1) 묶음 먼저(미커밋) → 옛 시스템 영구 삭제 + 같은 코드로 새 시스템 등록: 묶음 커밋을 기다린 뒤 23505
    expect(await overlap([[BATCH, batch('RA')]], [["delete from catalog.systems where code = 'RA'"], newSys('RA')])).toBe('23505 systems_code_batch_kept');
    // 2) 묶음 먼저(미커밋) → 그 시스템의 코드 바꾸기: 23503(묶음이 고아가 됨)
    expect(await overlap([[BATCH, batch('RB')]], [["update catalog.systems set code = 'RB2' where code = 'RB'"]])).toBe('23503 batches_system_fk');
    // 3) 반대 순서 — 시스템 영구 삭제 먼저(미커밋) → 그 코드로 묶음 넣기: 삭제 커밋을 기다린 뒤 시스템이 없어 23503
    expect(await overlap([["delete from catalog.systems where code = 'RC'"]], [[BATCH, batch('RC')]])).toBe('23503 batches_system_fk');
    // 4) 반대 순서 — 코드 바꾸기 먼저(미커밋) → 옛 코드로 묶음 넣기: 23503(옛 코드의 묶음이 남지 않는다)
    expect(await overlap([["update catalog.systems set code = 'RD2' where code = 'RD'"]], [[BATCH, batch('RD')]])).toBe('23503 batches_system_fk');
    // 끝 상태: 묶음이 있는 코드마다 시스템은 묶음보다 먼저 있던 그 시스템 하나뿐(새로 등록된 같은 코드 시스템 없음)
    const r = await app.pool.query<{ code: string; batches: number; systems: number }>("select c.code, (select count(*)::int from intake.batches b where b.system_code = c.code) batches, (select count(*)::int from catalog.systems s where s.code = c.code) systems from unnest(array['RA', 'RB', 'RB2', 'RC', 'RD', 'RD2']) c(code) order by 1");
    expect(r.rows).toEqual([
      { code: 'RA', batches: 1, systems: 1 }, { code: 'RB', batches: 1, systems: 1 }, { code: 'RB2', batches: 0, systems: 0 },
      { code: 'RC', batches: 0, systems: 0 }, { code: 'RD', batches: 0, systems: 0 }, { code: 'RD2', batches: 0, systems: 1 },
    ]);
  });

  it('[F-1608] 시점 종류 before_move를 넣을 수 있다 — 모르는 종류는 거절', async () => {
    const ck = await owner.pool.query<{ def: string }>("select pg_get_constraintdef(oid) def from pg_constraint where conname = 'ydoc_checkpoints_kind_ck'");
    expect(ck.rows[0]!.def).toContain("'before_move'");
    expect(ck.rows[0]!.def).not.toContain("'before_purge'");
  });
});
