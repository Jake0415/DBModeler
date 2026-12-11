import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { appendTypeLog, createDb, nextTypeRequestId, readTypeRuleVer, type Db } from '../../src/index.js';
import { seedCatalogDefaults } from '../../src/catalog-seed.js';
import { TYPE_LOG_ACTS_DB } from '../../src/schema-types.js';
import { seedTestTypes } from '../../src/type-seed.js';

// T-P3-401 — 0030까지 쓰던 DB를 0031로 올린 뒤: 값 그대로 · 타입 규칙 판(빈틈 · 고정 · 동시 저장) · 요청 · 옮긴 축약명 · 역할 권한 · 시험 시드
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

/** 0000 ~ last까지만 담은 마이그레이션 폴더 */
function upTo(last: number): string {
  const dir = mkdtempSync(join(tmpdir(), `neodb-${last}-`));
  cpSync(migrations, dir, { recursive: true });
  const file = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(file, 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
  for (const e of j.entries.filter((x) => x.idx > last)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= last);
  writeFileSync(file, JSON.stringify(j));
  return dir;
}

describe('0031 타입 규칙 변경 기록 · 타입 요청', () => {
  let box: RolePg, owner: Conn, app: Conn, ro: Conn, tmp: string;
  let before: unknown[], after: unknown[];
  const q = async (s: string, a: unknown[] = [], c: Conn = app) => (await c.pool.query(s, a)).rows as Array<Record<string, unknown>>;
  const dump = async () => [
    ...(await q("select to_jsonb(t) - 'rev' - 'why' - 'moved_to' r from types.logical_types t order by ab", [], owner)), ...(await q('select to_jsonb(t) r from types.type_maps t order by system_code', [], owner)),
  ];
  const log = (act: (typeof TYPE_LOG_ACTS_DB)[number], hold = 0) => app.db.transaction(async (tx) => {
    const v = await appendTypeLog(tx, { act, abs: ['JS'], target: 'JS · JSON', why: '시험', who: 'lee', whoName: '이데이터' });
    if (hold) await new Promise((r) => setTimeout(r, hold));
    return v;
  });

  beforeAll(async () => {
    box = await startRolePg();
    owner = createDb(box.uri('neodb_owner'), 2);
    tmp = upTo(30);
    await migrate(owner.db, { migrationsFolder: tmp });
    app = createDb(box.uri('neodb_app'), 6);
    ro = createDb(box.uri('neodb_ro'), 1);
    // 새 열이 없는 0030 모양 그대로 넣는다
    await q("insert into types.logical_types (ab, name, arg, kind) values ('V', '문자(가변)', 'n', 'std'), ('C', '문자(고정)', 'n', 'std')");
    await q("insert into catalog.naming_templates (id, ver, table_pattern, pk_pattern, fk_pattern, index_pattern) values ('default', 1, 't', 'p', 'f', 'i')");
    await q("insert into catalog.systems (code, name, dbms, schema_name) values ('ERP', '통합ERP', 'Oracle', 'ERP')");
    await q(`insert into types.type_maps (system_code, rules) values ('ERP', '{"V":[{"lo":1,"hi":10,"t":"X(n)"}]}')`);
    before = await dump();
    await migrate(owner.db, { migrationsFolder: migrations });
    after = await dump();
  });
  afterAll(async () => {
    await Promise.all([owner, app, ro].map((c) => c?.pool.end()));
    await box?.container.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it('업그레이드 — 쓰던 타입 · 매핑이 그대로이고 판은 1이다', async () => {
    expect(before).toHaveLength(3);
    expect(after).toEqual(before);
    expect(await q('select distinct rev::int, why, moved_to from types.logical_types')).toEqual([{ rev: 1, why: '', moved_to: null }]);
    expect(await readTypeRuleVer(app.db)).toBe(1);
  });

  it('판 — 바꾸면 하나씩 오르고, 요청 거절 · 도메인 이름 변경은 오르지 않는다', async () => {
    expect([await log('add'), await log('rename'), await log('reject'), await log('map')]).toEqual([2, 2, 2, 3]);
    expect(await readTypeRuleVer(app.db)).toBe(3);
    const put = (ver: number, act: string) => pgErr(q("insert into types.type_log (ver, act, target, why, who, who_name) values ($1, $2, 't', 'w', 'x', 'x')", [ver, act]));
    expect([await put(3, 'edit'), await put(5, 'edit'), await put(4, 'reject'), await put(4, 'zz')]).toEqual(['23514 type_log_seq', '23514 type_log_seq', '23514 type_log_seq', '23514 type_log_act_ck']);
  });

  it('겹친 저장은 차례로 — 둘 다 성공하고 번호가 이어진다', async () => {
    const at = await readTypeRuleVer(app.db);
    expect((await Promise.all([log('edit', 150), log('edit', 150), log('edit')])).sort((a, b) => a - b)).toEqual([at + 1, at + 2, at + 3]);
  });

  it('적은 기록은 고치거나 지울 수 없다 — 앱은 권한이 없고 소유 계정도 막힌다', async () => {
    expect([await pgErr(q("update types.type_log set why = 'x'")), await pgErr(q('delete from types.type_log'))]).toEqual(['42501', '42501']);
    expect([await pgErr(q("update types.type_log set why = 'x'", [], owner)), await pgErr(q('delete from types.type_log', [], owner))]).toEqual(['23514 type_log_fixed', '23514 type_log_fixed']);
  });

  describe('타입 요청', () => {
    const add = async () => app.db.transaction(async (tx) => {
      const id = await nextTypeRequestId(tx, 2026);
      await tx.execute(`insert into types.type_requests (id, system_code, phys, why, by, by_name) values ('${id}', 'ERP', 'JSON', '원문', 'park', '박설계')`);
      return id;
    });
    it('번호는 해마다 1부터 · 겹쳐 보내도 다르다', async () => {
      expect(await add()).toBe('TR-2026-0001');
      expect((await Promise.all([add(), add()])).sort()).toEqual(['TR-2026-0002', 'TR-2026-0003']);
      expect(await app.db.transaction((tx) => nextTypeRequestId(tx, 2027))).toBe('TR-2027-0001');
    });
    it('상태와 처리 결과 칸이 짝이다', async () => {
      const set = (s: string) => pgErr(q(`update types.type_requests set ${s} where id = 'TR-2026-0001'`));
      const done = "done_at = now(), done_by = 'lee', done_by_name = '이데이터'";
      expect([await set("state = 'rejected'"), await set(`state = 'rejected', ${done}`), await set(`state = 'registered', ${done}`), await set(`state = 'open', ${done}`)]).toEqual(Array(4).fill('23514 type_requests_done_ck'));
      expect([await set(`state = 'registered', ab = 'ZZ', ${done}`), await set(`state = 'registered', ab = 'V', rev = rev + 1, ${done}`)]).toEqual(['23503 type_requests_ab_logical_types_ab_fk', 'ok']);
      expect(await pgErr(q(`update types.type_requests set state = 'withdrawn', ${done} where id = 'TR-2026-0002'`))).toBe('ok');
    });
    it('앱은 보낸 내용을 고치거나 지울 수 없고, 읽기 계정은 보기만 한다', async () => {
      expect([await pgErr(q("update types.type_requests set phys = 'X'")), await pgErr(q('delete from types.type_requests'))]).toEqual(['42501', '42501']);
      expect((await q('select id from types.type_requests', [], ro)).length).toBe(3);
      expect(await pgErr(q("update types.type_requests set state = 'open'", [], ro))).toBe('25006'); // 읽기 전용 거래(0002)
    });
  });

  it('옮긴 축약명 — 사용 중지일 때만, 있는 타입으로만. 쓰는 중인 이름은 하나, 사용 중지한 이름은 다시 쓸 수 있다', async () => {
    const run = (s: string) => pgErr(q(s));
    await q("insert into types.logical_types (ab, name, arg, kind) values ('JS', 'JSON', '', 'add')");
    expect(await run("insert into types.logical_types (ab, name, arg, kind) values ('JN', 'JSON', '', 'add')")).toBe('23505 logical_types_live_name_uq');
    expect([await run("update types.logical_types set moved_to = 'V' where ab = 'JS'"), await run("update types.logical_types set status = '중지', moved_to = 'JS' where ab = 'JS'"), await run("update types.logical_types set status = '중지', moved_to = 'QQ' where ab = 'JS'")])
      .toEqual(['23514 logical_types_moved_ck', '23514 logical_types_moved_ck', '23503 logical_types_moved_fk']);
    await q("update types.logical_types set status = '중지' where ab = 'JS'");
    await q("insert into types.logical_types (ab, name, arg, kind) values ('JN', 'JSON', '', 'add')");
    expect(await run("update types.logical_types set moved_to = 'JN' where ab = 'JS'")).toBe('ok');
    // 쓰는 곳이 없는 축약명은 이름을 고칠 수 있다 — 가리키던 쪽도 따라간다
    expect(await run("update types.logical_types set ab = 'JX' where ab = 'JN'")).toBe('ok');
    expect(await q("select moved_to from types.logical_types where ab = 'JS'")).toEqual([{ moved_to: 'JX' }]);
  });

  it('[F-673] 시험 시드 — 길이를 받는 표준 외 타입을 한 번만 넣는다. 운영 시드에는 없다', async () => {
    await seedCatalogDefaults(app.db);
    expect(await q("select 1 from types.logical_types where ab = 'NV'")).toEqual([]);
    expect([await seedTestTypes(app.db), await seedTestTypes(app.db)]).toEqual([1, 0]);
    expect(await q("select arg, kind, dbms, status from types.logical_types where ab = 'NV'")).toEqual([{ arg: 'n', kind: 'dbms', dbms: 'Oracle', status: '사용' }]);
  });
});
