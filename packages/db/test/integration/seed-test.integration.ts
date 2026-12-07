import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { verify } from '@node-rs/argon2';
import { TEMP_PASSWORD_HOURS, TEST_ACCOUNTS } from '@neodb/domain';
import { IT_ROLE_PASSWORDS, startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { assertDevDatabase, runSeedTest, seedTestAccounts } from '../../src/test-accounts.js';
import type { Pool } from 'pg';

// 리뷰 TP117-06 — 시험 계정 시드(npm run db:seed:test)의 성공 경로(트랜잭션 본문)를 역할 컨테이너에서 소유 계정으로 실행한다. 추적 ID 없음.
// CLI 경로(runSeedTest)는 개발 DB(localhost:55432 · neodb_*)만 받는다 — 그 보호는 그대로 두고(마지막 시험), 여기서는
// 이 시험 컨테이너 주소만 받는 대상 판정을 seedTestAccounts에 넣는다.

const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
const PW = 'It-seed-password-1';
const DB_NAME = 'neodb_seedtest';
type Conn = { db: Db; pool: Pool };

describe('시험 계정 시드 — 역할 컨테이너 · 소유 계정(리뷰 TP117-06)', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  /** 이 시험 컨테이너의 이 DB만 받는다 — 다른 주소면 붙기 전에 멈춘다 */
  let onlyThisContainer: (url: string) => void;

  beforeAll(async () => {
    pg = await startRolePg(DB_NAME);
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
    const mine = new URL(pg.uri('neodb_owner'));
    onlyThisContainer = (url) => {
      const u = new URL(url);
      if (u.host !== mine.host || u.pathname !== `/${DB_NAME}` || u.search) throw new Error(`시험 컨테이너가 아닙니다: ${u.host}${u.pathname}`);
    };
  });
  afterAll(async () => {
    await app?.pool.end();
    await owner?.pool.end();
    await pg?.container.stop();
  });

  /** 앱 계정(neodb_app)으로 센다 — 시드가 만든 행이 운영과 같은 권한으로 읽히는지도 함께 본다 */
  const count = async (sql: string, params: unknown[] = []) => (await app.pool.query<{ n: number }>(sql, params)).rows[0]!.n;
  const seed = () => seedTestAccounts({ url: pg.uri('neodb_owner'), password: PW, assertTarget: onlyThisContainer });

  it('시험 계정 · 역할 · 시스템 · 감사 행을 만들고(앱 계정으로 읽힌다) 비밀번호 · 상태 · 기한 · 임시 비밀번호가 정의대로다', async () => {
    const ids = await seed();
    expect(ids).toEqual(TEST_ACCOUNTS.map((a) => a.id));
    expect(await count("select count(*)::int as n from iam.users where mail like '%@test.localhost'")).toBe(TEST_ACCOUNTS.length);
    expect(await count('select count(*)::int as n from iam.user_roles')).toBe(TEST_ACCOUNTS.reduce((n, a) => n + a.roles.length, 0));
    expect(await count('select count(*)::int as n from iam.user_systems')).toBe(TEST_ACCOUNTS.reduce((n, a) => n + a.systems.length, 0));
    expect(await count("select count(*)::int as n from audit.events where act = '시험 계정 재생성' and actor_id = 'system:seed-test' and kind = 'admin'")).toBe(1);

    const row = async (id: string) => (await app.pool.query<{ pw_hash: string; status: string; kind: string; until: string | null; pw_temp: boolean; temp_left: boolean | null; company: string }>(
      `select pw_hash, status, kind, until::text as until, pw_temp, pw_temp_until > now() as temp_left, company from iam.users where id = $1`, [id])).rows[0]!;
    const tadm = await row('tadm');
    expect(await verify(tadm.pw_hash, PW)).toBe(true);
    expect(tadm).toMatchObject({ status: 'active', kind: 'in', until: null, pw_temp: false, temp_left: null, company: '시험기관' });
    expect(await row('tstop')).toMatchObject({ status: 'stopped' });
    expect(await row('tdatmp')).toMatchObject({ pw_temp: true, temp_left: true });
    expect(await row('tmod')).toMatchObject({ kind: 'out', company: '(주)시험정보' });
    expect((await row('tmod')).until).not.toBeNull();
    expect(await row('taud')).toMatchObject({ kind: 'aud', company: '(주)시험감리' });
  });

  it('[S-13][T-P1-13s] 계정마다 정의된 가짜 전화번호(010-0000-00NN · 사용자 양식 형식)가 들어간다 · [S-09] tdatmp 기한 = 지금 + TEMP_PASSWORD_HOURS', async () => {
    // 바로 앞 시험의 시드 결과를 본다(다시 시드하면 뒤 시험이 세는 감사 행 수가 바뀐다)
    const rows = (await app.pool.query<{ id: string; phone: string }>("select id, phone from iam.users where mail like '%@test.localhost' order by id")).rows;
    expect(Object.fromEntries(rows.map((r) => [r.id, r.phone]))).toEqual(Object.fromEntries(TEST_ACCOUNTS.map((a) => [a.id, a.phone])));
    for (const r of rows) expect(r.phone).toMatch(/^010-0000-00\d{2}$/);
    const left = (await app.pool.query<{ h: number }>("select extract(epoch from pw_temp_until - now()) / 3600 as h from iam.users where id = 'tdatmp'")).rows[0]!.h;
    expect(Number(left)).toBeGreaterThan(TEMP_PASSWORD_HOURS - 0.1);
    expect(Number(left)).toBeLessThanOrEqual(TEMP_PASSWORD_HOURS);
  });

  it('다시 실행하면 시드 계정만 지우고 새로 만든다 — 그 계정의 세션은 끝나고, 시드가 만들지 않은 계정은 그대로', async () => {
    const first = TEST_ACCOUNTS[0]!.id;
    await owner.pool.query("insert into iam.users (id, name, mail, pw_hash) values ('keep-me', '남는 계정', 'keep@corp.example', 'x')");
    await owner.pool.query("insert into iam.sessions (id, user_id, rev, expires_at) values ('sess-seed-1', $1, 0, now() + interval '1 hour')", [first]);
    await seed();
    expect(await count("select count(*)::int as n from iam.sessions where id = 'sess-seed-1'")).toBe(0);
    expect(await count("select count(*)::int as n from iam.users where id = 'keep-me'")).toBe(1);
    expect(await count("select count(*)::int as n from iam.users where mail like '%@test.localhost'")).toBe(TEST_ACCOUNTS.length);
    expect(await count("select count(*)::int as n from audit.events where act = '시험 계정 재생성'")).toBe(2);
  });

  it('[FB-7] 시드는 catalog 시스템 · 영역과 할당 업무 영역을 만들지 않는다(D-043 — E2E가 API로 만든다) · 두 번 돌려도 0', async () => {
    await seed();
    await seed();
    expect(await count('select count(*)::int as n from catalog.systems')).toBe(0);
    expect(await count('select count(*)::int as n from catalog.areas')).toBe(0);
    expect(await count('select count(*)::int as n from iam.user_areas')).toBe(0);
  });

  it('[FB-7] 다시 실행하면 시드 계정의 할당 업무 영역은 함께 지워진다(CASCADE) · 영역은 그대로', async () => {
    await owner.pool.query(`insert into catalog.naming_templates (id, ver, table_pattern, pk_pattern, fk_pattern, index_pattern, created_by)
      values ('default', 1, 'TB_%(EntityStdName)', 'x', 'y', 'z', 'tadm') on conflict do nothing`);
    await owner.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ('ERP', '통합ERP', 'Oracle', 'ERP')");
    const area = (await owner.pool.query<{ id: string }>("insert into catalog.areas (system_code, name) values ('ERP', '인사관리') returning id")).rows[0]!.id;
    await app.pool.query("insert into iam.user_areas (user_id, area_id, by) values ('tbiz', $1, 'tadm')", [area]);
    try {
      await seed();
      expect(await count('select count(*)::int as n from iam.user_areas')).toBe(0);
      expect(await count('select count(*)::int as n from catalog.areas where id = $1', [area])).toBe(1);
    } finally {
      await owner.pool.query('delete from catalog.areas where id = $1', [area]);
      await owner.pool.query("delete from catalog.systems where code = 'ERP'");
    }
  });

  it('같은 ID의 다른 계정(시험 메일이 아님)이 있으면 아무것도 바꾸지 않고 중단한다(한 트랜잭션)', async () => {
    const id = TEST_ACCOUNTS[1]!.id;
    await owner.pool.query("update iam.users set mail = 'real-person@corp.example' where id = $1", [id]);
    const users = await count('select count(*)::int as n from iam.users');
    const roles = await count('select count(*)::int as n from iam.user_roles');
    const audits = await count("select count(*)::int as n from audit.events where act = '시험 계정 재생성'");
    try {
      await expect(seed()).rejects.toThrow(new RegExp(`시험 계정과 같은 ID의 다른 계정이 있어 중단합니다: ${id}`));
      expect(await count('select count(*)::int as n from iam.users')).toBe(users);
      expect(await count('select count(*)::int as n from iam.user_roles')).toBe(roles);
      expect(await count("select count(*)::int as n from audit.events where act = '시험 계정 재생성'")).toBe(audits);
    } finally {
      await owner.pool.query('update iam.users set mail = $2 where id = $1', [id, `${id}@test.localhost`]);
    }
  });

  it('앱 계정 주소로는 사전 점검이 멈춘다 — 시험 계정은 소유 계정으로만 만든다', async () => {
    await expect(seedTestAccounts({ url: pg.uri('neodb_app'), password: PW, assertTarget: onlyThisContainer }))
      .rejects.toThrow(/소유 계정 neodb_owner로 붙어야 합니다\(지금 neodb_app\)/);
  });

  it('기본 대상 판정(CLI 경로 runSeedTest)은 이 시험 컨테이너 주소를 붙기 전에 거부한다 — 개발 DB(localhost:55432 · neodb_*)만', async () => {
    const runs = await count("select count(*)::int as n from audit.events where act = '시험 계정 재생성'");
    expect(() => assertDevDatabase(pg.uri('neodb_owner'))).toThrow(/개발 DB가 아닙니다/);
    await expect(seedTestAccounts({ url: pg.uri('neodb_owner'), password: PW })).rejects.toThrow(/개발 DB가 아닙니다/);
    const logs: string[] = [];
    await expect(runSeedTest(['node', 'seed-test.js', '--test-accounts'], { DATABASE_OWNER_URL: pg.uri('neodb_owner'), TEST_PASSWORD: PW }, (l) => { logs.push(l); }))
      .rejects.toThrow(/개발 DB가 아닙니다/);
    expect(logs.join('\n')).toMatch(new RegExp(`대상 DB: ${DB_NAME} \\(.*DATABASE_OWNER_URL · 사용자 neodb_owner\\)`));
    expect(logs.join('\n')).not.toContain(IT_ROLE_PASSWORDS.neodb_owner);
    expect(await count("select count(*)::int as n from audit.events where act = '시험 계정 재생성'")).toBe(runs); // 거부된 실행은 아무것도 남기지 않았다
  });
});
