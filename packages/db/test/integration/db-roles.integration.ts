import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { INITDB_SQL, IT_ROLE_PASSWORDS, pinnedPostgresImage, startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, formatDbError, type Db } from '../../src/index.js';
import { ensureAuditPartitions, insertAudit } from '../../src/audit.js';
import { ownerPreflight } from '../../src/roles.js';
import type { Pool } from 'pg';

// T-P1-17 DB 역할 · 권한(인프라 03 §6.1 · §14 I-03 · F-099) 통합 시험 — 추적 ID 없음(01-task-list T-P1-17 행에 ID 없음).
// 개발 compose와 같은 초기화 SQL(infra/postgres/initdb)로 역할을 만든 컨테이너에 소유 계정으로 마이그레이션한 뒤, 역할마다 실제로 붙어 본다.

const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

/** 권한 거부(42501 insufficient_privilege) */
async function denied(p: Promise<unknown>): Promise<void> {
  await expect(p).rejects.toMatchObject({ code: '42501' });
}

/** drizzle은 질의 오류를 감싼다 — 원인 사슬까지 글로 */
async function failText(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { return formatDbError(e, {}); }
  throw new Error('실패해야 하는데 성공했습니다');
}

/** 앞 n개 마이그레이션만 담은 폴더(기존 개발 DB 상태 만들기) */
function firstMigrations(n: number): string {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-roles-mig-'));
  mkdirSync(join(dir, 'meta'));
  const journal = JSON.parse(readFileSync(join(migrations, 'meta/_journal.json'), 'utf8')) as { entries: Array<{ tag: string }> };
  const entries = journal.entries.slice(0, n);
  writeFileSync(join(dir, 'meta/_journal.json'), JSON.stringify({ ...journal, entries }));
  for (const e of entries) writeFileSync(join(dir, `${e.tag}.sql`), readFileSync(join(migrations, `${e.tag}.sql`), 'utf8'));
  return dir;
}

describe('DB 역할 · 권한 — 초기화 SQL로 역할을 만든 컨테이너, 소유 계정 마이그레이션', () => {
  let pg: RolePg;
  let su: Conn;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;
  let backup: Conn;

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    su = createDb(pg.superUri(), 2);
    app = createDb(pg.uri('neodb_app'), 2);
    ro = createDb(pg.uri('neodb_ro'), 2);
    backup = createDb(pg.uri('neodb_backup'), 1);
  });
  afterAll(async () => {
    for (const c of [su, owner, app, ro, backup]) await c?.pool.end();
    await pg?.container.stop();
  });

  // ── 거부 경로(I-03 인수 기준 먼저) ──
  it('I-03 인수 기준: neodb_app은 audit.events를 UPDATE · DELETE · TRUNCATE 할 수 없다(파티션에 직접도)', async () => {
    await app.db.transaction((tx) => insertAudit(tx, { act: '권한 시험 행', actor: { id: 'kim', name: '김' } }));
    const part = (await app.pool.query<{ p: string }>(
      `select c.oid::regclass::text as p from pg_inherits i join pg_class c on c.oid = i.inhrelid where i.inhparent = 'audit.events'::regclass order by 1 limit 1`)).rows[0]!.p;
    await denied(app.pool.query("update audit.events set why = '바꿈'"));
    await denied(app.pool.query('delete from audit.events'));
    await denied(app.pool.query('truncate audit.events'));
    await denied(app.pool.query(`update ${part} set why = '바꿈'`));
    await denied(app.pool.query(`delete from ${part}`));
    await denied(app.pool.query('update audit.events_legacy set why = 1::text'));
    const n = await owner.pool.query<{ n: number }>("select count(*)::int as n from audit.events where act = '권한 시험 행' and why = ''");
    expect(n.rows[0]!.n).toBe(1);
  });

  it('neodb_app은 DDL을 할 수 없다(표 만들기 · 바꾸기 · 지우기 · 색인 · 스키마 · public)', async () => {
    await denied(app.pool.query('create table iam.x (id int)'));
    await denied(app.pool.query('alter table iam.users add column x int'));
    await denied(app.pool.query('drop table iam.reserved_ids'));
    await denied(app.pool.query('create index x_idx on audit.events (act)'));
    await denied(app.pool.query('create schema x'));
    await denied(app.pool.query('create table public.x (id int)'));
    await denied(app.pool.query('truncate iam.reserved_ids'));
  });

  it('neodb_app은 마이그레이션 기록 · 감사 순번 되감기(setval) · 대조 함수에 손댈 수 없다', async () => {
    await denied(app.pool.query('select * from drizzle.__drizzle_migrations'));
    await denied(app.pool.query("select setval('audit.events_id_seq', 1)"));
    await denied(app.pool.query('select audit.events_legacy_check()'));
  });

  it('neodb_ro는 쓰기가 막힌다(기본 읽기 전용 트랜잭션 + 권한 자체도 없음) · 파티션 함수도 못 부른다', async () => {
    await expect(ro.pool.query("insert into iam.reserved_ids (id) values ('ro-x')")).rejects.toMatchObject({ code: '25006' });
    const c = await ro.pool.connect();
    try {
      await c.query('begin read write');
      await expect(c.query("insert into iam.reserved_ids (id) values ('ro-x')")).rejects.toMatchObject({ code: '42501' });
      await c.query('rollback');
      await c.query('begin read write');
      await expect(c.query("insert into audit.events (act) values ('ro')")).rejects.toMatchObject({ code: '42501' });
      await c.query('rollback');
      await c.query('begin read write');
      await expect(c.query('delete from iam.users')).rejects.toMatchObject({ code: '42501' });
      await c.query('rollback');
    } finally { c.release(); }
    await denied(ro.pool.query('select audit.ensure_events_partitions(now(), 1)'));
  });

  it('neodb_backup은 복제 권한만 — 업무 표를 읽을 수 없다', async () => {
    const r = await su.pool.query(`select rolreplication, rolsuper, pg_has_role('neodb_backup', 'pg_checkpoint', 'member') as ckpt,
      has_function_privilege('neodb_backup', 'pg_backup_start(text, boolean)', 'EXECUTE') as start from pg_roles where rolname = 'neodb_backup'`);
    expect(r.rows[0]).toEqual({ rolreplication: true, rolsuper: false, ckpt: true, start: true });
    await denied(backup.pool.query('select * from iam.users'));
    await denied(backup.pool.query('select * from audit.events'));
  });

  it('PUBLIC은 DB 접속 · 임시 표 · public 스키마 CREATE 권한이 없고, 역할 사이 소속이 없다', async () => {
    const r = await su.pool.query(`select has_database_privilege('public', current_database(), 'CONNECT') as conn,
      has_database_privilege('public', current_database(), 'TEMP') as tmp, has_schema_privilege('public', 'public', 'CREATE') as pub,
      has_database_privilege('neodb_app', current_database(), 'CREATE') as app_create,
      (select count(*)::int from pg_auth_members am join pg_roles g on g.oid = am.roleid join pg_roles m on m.oid = am.member
        where g.rolname like 'neodb\\_%' and m.rolname like 'neodb\\_%') as members`);
    expect(r.rows[0]).toEqual({ conn: false, tmp: false, pub: false, app_create: false, members: 0 });
  });

  // ── 허용 경로 ──
  it('neodb_app은 감사 표 INSERT · SELECT, 업무 표 CRUD가 된다', async () => {
    await app.db.transaction((tx) => insertAudit(tx, { act: '허용 시험', actor: { id: 'lee', name: '이' }, after: { a: 1 } }));
    const got = await app.pool.query<{ n: number }>("select count(*)::int as n from audit.events where act = '허용 시험'");
    expect(got.rows[0]!.n).toBe(1);
    await app.pool.query("insert into iam.reserved_ids (id) values ('it-crud')");
    expect((await app.pool.query("select id from iam.reserved_ids where id = 'it-crud'")).rowCount).toBe(1);
    await app.pool.query("update iam.reserved_ids set id = 'it-crud2' where id = 'it-crud'");
    expect((await app.pool.query("delete from iam.reserved_ids where id = 'it-crud2'")).rowCount).toBe(1);
    expect((await ro.pool.query("select count(*)::int as n from audit.events where act = '허용 시험'")).rows[0].n).toBe(1);
  });

  it('F-099: neodb_app이 ensure_events_partitions로 앞으로의 달 파티션을 만든다(소유 neodb_owner) · 그 달 행 쓰기는 되고 고치기는 안 된다', async () => {
    const future = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 3, 15));
    const made = await ensureAuditPartitions(app.db, future, 1);
    const ym = (d: number) => { const x = new Date(Date.UTC(future.getUTCFullYear(), future.getUTCMonth() + d, 1)); return `events_y${x.getUTCFullYear()}m${String(x.getUTCMonth() + 1).padStart(2, '0')}`; };
    expect(made).toEqual([ym(0), ym(1)]);
    const own = await su.pool.query<{ o: string }>(`select pg_get_userbyid(relowner) as o from pg_class where relname = $1`, [ym(0)]);
    expect(own.rows[0]!.o).toBe('neodb_owner');
    await app.pool.query("insert into audit.events (at, act) values ($1, '다음 달 행')", [future.toISOString()]);
    await denied(app.pool.query(`update audit.${ym(0)} set why = 'x'`));
    expect(await ensureAuditPartitions(app.db, future, 1)).toEqual([]); // 다시 불러도 안전
  });

  it('파티션 함수: SECURITY DEFINER · 소유 neodb_owner · search_path 고정 · 실행 권한은 neodb_app만(PUBLIC 회수)', async () => {
    const r = await su.pool.query<{ f: string; definer: boolean; owner: string; cfg: string[]; pub: boolean; app: boolean; ro: boolean }>(
      `select p.oid::regprocedure::text as f, p.prosecdef as definer, pg_get_userbyid(p.proowner) as owner, p.proconfig as cfg,
         exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as pub,
         has_function_privilege('neodb_app', p.oid, 'EXECUTE') as app, has_function_privilege('neodb_ro', p.oid, 'EXECUTE') as ro
       from pg_proc p where p.pronamespace = 'audit'::regnamespace and p.proname like 'ensure_events_partition%' order by p.oid::regprocedure::text collate "C"`);
    expect(r.rows).toEqual([
      { f: 'audit.ensure_events_partition(timestamp with time zone)', definer: true, owner: 'neodb_owner', cfg: ['search_path=pg_catalog, audit, pg_temp'], pub: false, app: true, ro: false },
      { f: 'audit.ensure_events_partitions(timestamp with time zone,integer)', definer: true, owner: 'neodb_owner', cfg: ['search_path=pg_catalog, audit, pg_temp'], pub: false, app: true, ro: false },
    ]);
  });

  it('업무 스키마(iam · audit)는 neodb_app USAGE가 있고 모든 스키마 · 개체 소유는 neodb_owner · pg_trgm이 있다', async () => {
    const r = await su.pool.query(`select
      (select string_agg(nspname, ',' order by nspname) from pg_namespace where nspname not like 'pg\\_%' and nspname not in ('information_schema', 'public')
         and has_schema_privilege('neodb_app', oid, 'USAGE')) as app_usage,
      (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('iam', 'audit', 'drizzle')
         and c.relkind in ('r', 'p', 'S') and c.relowner <> 'neodb_owner'::regrole) as foreign_owned,
      (select extname from pg_extension where extname = 'pg_trgm') as trgm,
      pg_get_userbyid((select datdba from pg_database where datname = current_database())) as db_owner`);
    expect(r.rows[0]).toEqual({ app_usage: 'audit,iam', foreign_owned: 0, trgm: 'pg_trgm', db_owner: 'neodb_owner' });
  });

  it('소유 계정 사전 점검은 통과하고, 앱 계정으로 붙으면 이유를 보이며 멈춘다', async () => {
    await expect(ownerPreflight(owner.pool)).resolves.toBeUndefined();
    await expect(ownerPreflight(app.pool)).rejects.toThrow(/소유 계정 neodb_owner로 붙어야 합니다\(지금 neodb_app\)/);
  });

  it('앱 계정으로 마이그레이션하면 0002가 이유를 보이며 멈춘다(DDL 권한도 없다)', async () => {
    await expect(failText(migrate(app.db, { migrationsFolder: migrations }))).resolves.toMatch(/permission denied|권한/);
  });

  // ── 다시 실행 · 다시 맞춤 ──
  it('초기화 SQL을 두 번 실행해도 안전하다(있는 역할은 건너뜀 · 소속은 다시 맞춤) — 앱 접속 · 권한 그대로', async () => {
    await su.pool.query('grant neodb_owner to neodb_app'); // 누가 잘못 붙인 소속
    for (let i = 0; i < 2; i++) {
      for (const f of INITDB_SQL) {
        const r = await pg.psqlFile(f);
        expect(r.exitCode, `${f}: ${r.output}`).toBe(0);
      }
    }
    const members = await su.pool.query("select count(*)::int as n from pg_auth_members where member = 'neodb_app'::regrole");
    expect(members.rows[0].n).toBe(0);
    const again = await pg.psqlFile(INITDB_SQL[0]);
    expect(again.output).toMatch(/역할 neodb_owner: 이미 있음/);
    const roles = await su.pool.query("select count(*)::int as n from pg_roles where rolname in ('neodb_owner','neodb_app','neodb_ro','neodb_backup')");
    expect(roles.rows[0].n).toBe(4);
    const fresh = createDb(pg.uri('neodb_app'), 1); // 비밀번호도 그대로 맞춰져 새 연결이 된다
    try {
      await fresh.db.transaction((tx) => insertAudit(tx, { act: '다시 실행 뒤' }));
      await denied(fresh.pool.query('delete from audit.events'));
    } finally { await fresh.pool.end(); }
  });

  it('초기화 SQL이 CRLF 줄 끝이어도(Windows 체크아웃) 같은 결과다', async () => {
    for (const [i, f] of ['10-roles.sql', '20-database.sql'].entries()) {
      const body = readFileSync(fileURLToPath(new URL(`../../../../infra/postgres/initdb/${f}`, import.meta.url)), 'utf8').replace(/\r?\n/g, '\r\n');
      await pg.container.copyContentToContainer([{ content: body, target: `/tmp/crlf-${f}` }]);
      const r = await pg.psqlFile(`/tmp/crlf-${f}`);
      expect(r.exitCode, r.output).toBe(0);
      expect(r.output).toMatch(i === 0 ? /역할 neodb_app: 이미 있음 — 속성 다시 맞춤 · 비밀번호 맞춤/ : /소유 neodb_owner · 업무 역할 CONNECT만/);
    }
    const c = createDb(pg.uri('neodb_app'), 1); // \getenv 값 끝에 CR이 붙었다면 비밀번호가 달라져 붙지 못한다
    try { expect((await c.pool.query('select current_user as u')).rows[0].u).toBe('neodb_app'); } finally { await c.pool.end(); }
  });

  it('비밀번호 환경 변수 없이 다시 실행하면 있는 역할의 비밀번호는 그대로 둔다', async () => {
    const r = await pg.container.exec(['env', '-u', 'NEODB_APP_PASSWORD', 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'neodb', '-d', pg.database, '-f', INITDB_SQL[0]]);
    expect(r.exitCode, r.output).toBe(0);
    expect(r.output).toMatch(/역할 neodb_app: 이미 있음 — 속성 다시 맞춤 · 비밀번호 그대로/);
    const c = createDb(pg.uri('neodb_app'), 1);
    try { expect((await c.pool.query('select current_user as u')).rows[0].u).toBe('neodb_app'); } finally { await c.pool.end(); }
  });

  // ── 기존 개발 DB 경로: 슈퍼유저로 마이그레이션된 DB → db:roles(20-database.sql) → 소유 계정 마이그레이션 ──
  it('슈퍼유저로 0000 · 0001까지 마이그레이션된 기존 DB: 소유 이전 전에는 이유를 보이며 멈추고, 20-database.sql 뒤에는 0002가 적용된다(행 그대로)', async () => {
    await su.pool.query('create database neodb_old'); // 옛 방식 — 슈퍼유저 소유 DB
    const oldSu = createDb(pg.superUri('neodb_old'), 1);
    const oldOwner = createDb(pg.uri('neodb_owner', 'neodb_old'), 1);
    const dir = firstMigrations(2);
    try {
      await migrate(oldSu.db, { migrationsFolder: dir });
      await oldSu.pool.query("insert into iam.reserved_ids (id) values ('old-1'), ('old-2')");
      await oldSu.db.transaction((tx) => insertAudit(tx, { act: '옛 행' }));
      const before = (await oldSu.pool.query('select (select count(*) from iam.reserved_ids)::int as r, (select count(*) from audit.events)::int as a')).rows[0];

      await expect(ownerPreflight(oldOwner.pool)).rejects.toThrow(/스키마\(audit, drizzle, iam\)의 소유가 neodb_owner가 아닙니다 — .*npm run db:roles/);
      await expect(failText(migrate(oldOwner.db, { migrationsFolder: migrations }))).resolves.toMatch(/permission denied|소유가 neodb_owner가 아닌/);

      for (const f of INITDB_SQL) {
        const r = await pg.psqlFile(f, 'neodb_old');
        expect(r.exitCode, r.output).toBe(0);
      }
      await expect(ownerPreflight(oldOwner.pool)).resolves.toBeUndefined();
      await migrate(oldOwner.db, { migrationsFolder: migrations });
      const after = (await oldSu.pool.query('select (select count(*) from iam.reserved_ids)::int as r, (select count(*) from audit.events)::int as a')).rows[0];
      expect(after).toEqual(before);
      const oldApp = createDb(pg.uri('neodb_app', 'neodb_old'), 1);
      try {
        await oldApp.db.transaction((tx) => insertAudit(tx, { act: '이전 뒤 앱 쓰기' }));
        await denied(oldApp.pool.query('delete from audit.events'));
      } finally { await oldApp.pool.end(); }
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await oldSu.pool.end(); await oldOwner.pool.end();
    }
  });

  it('소유 계정이라도 0002 사전 점검이 소유가 다른 개체를 찾으면 이유를 보이며 멈춘다', async () => {
    await su.pool.query('create database neodb_mixed owner neodb_owner');
    const mOwner = createDb(pg.uri('neodb_owner', 'neodb_mixed'), 1);
    const mSu = createDb(pg.superUri('neodb_mixed'), 1);
    const dir = firstMigrations(2);
    try {
      await migrate(mOwner.db, { migrationsFolder: dir });
      await mSu.pool.query('alter table iam.reserved_ids owner to neodb'); // 표 하나만 슈퍼유저 소유
      await expect(failText(migrate(mOwner.db, { migrationsFolder: migrations }))).resolves.toMatch(/소유가 neodb_owner가 아닌 개체가 있습니다\(iam\.reserved_ids/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await mOwner.pool.end(); await mSu.pool.end();
    }
  });
});

describe('역할 없이 띄운 컨테이너 — 마이그레이션 0002가 이유를 보이며 멈춘다', () => {
  it('역할이 없으면 "DB 역할이 없습니다"로 실패하고 아무것도 남기지 않는다(한 트랜잭션)', async () => {
    const container = await new PostgreSqlContainer(pinnedPostgresImage()).withDatabase('neodb_noroles').withUsername('neodb').withPassword('neodb-it').start();
    const c = createDb(container.getConnectionUri(), 1);
    try {
      await expect(failText(migrate(c.db, { migrationsFolder: migrations }))).resolves.toMatch(/DB 역할이 없습니다\(neodb_owner, neodb_app, neodb_ro, neodb_backup\) — .*npm run db:roles/);
      await expect(ownerPreflight(c.pool)).rejects.toThrow(/DB 역할이 없습니다/);
      const left = await c.pool.query("select count(*)::int as n from pg_namespace where nspname in ('iam', 'audit')");
      expect(left.rows[0].n).toBe(0);
    } finally { await c.pool.end(); await container.stop(); }
  });

  it('시험 비밀번호 상수는 역할 4개 모두를 덮는다', () => {
    expect(Object.keys(IT_ROLE_PASSWORDS)).toEqual(['neodb_owner', 'neodb_app', 'neodb_ro', 'neodb_backup']);
  });
});
