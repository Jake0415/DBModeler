import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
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
/** 마이그레이션 전체 수(journal) — 새 마이그레이션(0003 dict 등)이 생겨도 그대로 맞는다 */
const ALL_MIGRATIONS = (JSON.parse(readFileSync(join(migrations, 'meta/_journal.json'), 'utf8')) as { entries: unknown[] }).entries.length;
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

  it('업무 스키마(iam · audit · dict · catalog · types · model · appr · outbox · api · intake · outputs · notify · policy · org · dbcat · ops)는 neodb_app USAGE가 있고 모든 스키마 · 개체 소유는 neodb_owner · pg_trgm이 있다', async () => {
    const r = await su.pool.query(`select
      (select string_agg(nspname, ',' order by nspname) from pg_namespace where nspname not like 'pg\\_%' and nspname not in ('information_schema', 'public')
         and has_schema_privilege('neodb_app', oid, 'USAGE')) as app_usage,
      (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('iam', 'audit', 'drizzle', 'dict', 'catalog', 'types', 'model', 'appr', 'outbox', 'api', 'intake', 'outputs', 'notify', 'policy', 'org', 'dbcat', 'ops')
         and c.relkind in ('r', 'p', 'S') and c.relowner <> 'neodb_owner'::regrole) as foreign_owned,
      (select extname from pg_extension where extname = 'pg_trgm') as trgm,
      pg_get_userbyid((select datdba from pg_database where datname = current_database())) as db_owner`);
    expect(r.rows[0]).toEqual({ app_usage: 'api,appr,audit,catalog,dbcat,dict,iam,intake,model,notify,ops,org,outbox,outputs,policy,types', foreign_owned: 0, trgm: 'pg_trgm', db_owner: 'neodb_owner' });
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
      const r = await pg.psqlFile(`/tmp/crlf-${f}`, undefined, { NEODB_RESET_ROLE_PASSWORDS: '1' });
      expect(r.exitCode, r.output).toBe(0);
      expect(r.output).toMatch(i === 0 ? /역할 neodb_app: 이미 있음 — 속성 다시 맞춤 · 비밀번호 다시 맞춤/ : /소유 neodb_owner · 업무 역할 CONNECT만/);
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

  // ── 수정 1(리뷰 TP117-02 · 04 · 05) — 클러스터 상태(역할 비밀번호 · 소속 · 서버 설정)를 잠깐 바꾸므로 맨 뒤에서, finally로 되돌린다 ──

  /** 새 업무 DB(소유 neodb_owner · 20-database.sql)에 앞 n개 마이그레이션까지 소유 계정으로 — 그 DB의 소유 · 슈퍼유저 연결 */
  async function freshDb(name: string, n: number) {
    await su.pool.query(`create database ${name} owner neodb_owner`);
    const r = await pg.psqlFile(INITDB_SQL[1], name);
    expect(r.exitCode, r.output).toBe(0);
    const o = createDb(pg.uri('neodb_owner', name), 1);
    const s = createDb(pg.superUri(name), 1);
    const dir = firstMigrations(n);
    try { await migrate(o.db, { migrationsFolder: dir }); } finally { rmSync(dir, { recursive: true, force: true }); }
    return { o, s, async end() { await o.pool.end(); await s.pool.end(); } };
  }
  const applied = async (c: Conn) => (await c.pool.query<{ n: number }>('select count(*)::int as n from drizzle.__drizzle_migrations')).rows[0]!.n;
  const firstPartition = async (c: Conn) => (await c.pool.query<{ p: string }>(
    `select c.oid::regclass::text as p from pg_inherits i join pg_class c on c.oid = i.inhrelid where i.inhparent = 'audit.events'::regclass order by 1 limit 1`)).rows[0]!.p;
  /** 그 주소로 새로 붙어 본 사용자 — 비밀번호가 맞는지 */
  const whoAt = async (url: string) => { const c = createDb(url, 1); try { return (await c.pool.query<{ u: string }>('select current_user as u')).rows[0]!.u; } finally { await c.pool.end(); } };
  const withPw = (role: 'neodb_app' | 'neodb_ro', pw: string) => pg.uri(role).replace(`:${IT_ROLE_PASSWORDS[role]}@`, `:${pw}@`);

  it('있는 역할의 비밀번호는 그대로 — worktree 준비처럼 비밀번호 값을 넘겨도 바꾸지 않고, NEODB_RESET_ROLE_PASSWORDS=1일 때만 다시 맞춘다(리뷰 TP117-02)', async () => {
    const other = 'ro-other-pw-7';
    await su.pool.query(`alter role neodb_ro password '${other}'`); // 누가 다른 값으로 바꿔 둔 공용 역할
    try {
      // scripts/worktree-env.ps1은 개발 비밀번호 4개를 docker exec -e로 넘긴다 — 같은 모양으로 실행
      const dev = { NEODB_OWNER_PASSWORD: 'neodb-owner-dev', NEODB_APP_PASSWORD: 'neodb-app-dev', NEODB_RO_PASSWORD: 'neodb-ro-dev', NEODB_BACKUP_PASSWORD: 'neodb-backup-dev' };
      const r = await pg.psqlFile(INITDB_SQL[0], undefined, dev);
      expect(r.exitCode, r.output).toBe(0);
      for (const role of ['neodb_owner', 'neodb_app', 'neodb_ro', 'neodb_backup']) {
        expect(r.output).toMatch(new RegExp(`역할 ${role}: 이미 있음 — 속성 다시 맞춤 · 비밀번호 그대로`));
      }
      expect(await whoAt(withPw('neodb_ro', other))).toBe('neodb_ro');
      await expect(whoAt(withPw('neodb_ro', 'neodb-ro-dev'))).rejects.toMatchObject({ code: '28P01' });
      expect(await whoAt(pg.uri('neodb_app'))).toBe('neodb_app'); // 앱 역할도 개발 값으로 바뀌지 않았다
      // 명시적 다시 맞춤 — 컨테이너 환경 변수(시험 값)로
      const reset = await pg.psqlFile(INITDB_SQL[0], undefined, { NEODB_RESET_ROLE_PASSWORDS: '1' });
      expect(reset.exitCode, reset.output).toBe(0);
      expect(reset.output).toMatch(/역할 neodb_ro: 이미 있음 — 속성 다시 맞춤 · 비밀번호 다시 맞춤/);
      expect(await whoAt(pg.uri('neodb_ro'))).toBe('neodb_ro');
    } finally {
      await su.pool.query(`alter role neodb_ro password '${IT_ROLE_PASSWORDS.neodb_ro}'`);
    }
  });

  it('역할 비밀번호를 다시 맞춰도 서버 로그(컨테이너 로그)에 비밀번호 글자가 남지 않는다 — 모든 문장을 기록하는 서버에서도(리뷰 TP117-05)', async () => {
    const secret = `Role-Secret-${randomUUID()}`;
    const probe = `log-probe-${randomUUID()}`;
    const logs = () => { const r = spawnSync('docker', ['logs', pg.name], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }); return `${r.stdout ?? ''}${r.stderr ?? ''}`; };
    await su.pool.query("alter system set log_statement = 'all'");
    await su.pool.query('alter system set log_min_duration_statement = 0');
    await su.pool.query('select pg_reload_conf()');
    try {
      // 기록이 실제로 켜졌는지 먼저 — 새 세션의 문장이 로그에 나와야 이 시험이 뜻을 갖는다
      await vi.waitFor(async () => {
        await pg.container.exec(['psql', '-X', '-q', '-U', 'neodb', '-d', pg.database, '-c', `select '${probe}'`]);
        expect(logs()).toContain(probe);
      }, { timeout: 20_000, interval: 500 });
      const r = await pg.psqlFile(INITDB_SQL[0], undefined, { NEODB_APP_PASSWORD: secret, NEODB_RESET_ROLE_PASSWORDS: '1' });
      expect(r.exitCode, r.output).toBe(0);
      expect(r.output).toMatch(/역할 neodb_app: 이미 있음 — 속성 다시 맞춤 · 비밀번호 다시 맞춤/);
      expect(r.output).not.toContain(secret);
      expect(await whoAt(withPw('neodb_app', secret))).toBe('neodb_app'); // 비밀번호 설정 경로가 실제로 돌았다
      expect(logs()).not.toContain(secret);
    } finally {
      await su.pool.query('alter system reset log_statement');
      await su.pool.query('alter system reset log_min_duration_statement');
      await su.pool.query('select pg_reload_conf()');
      const back = await pg.psqlFile(INITDB_SQL[0], undefined, { NEODB_RESET_ROLE_PASSWORDS: '1' });
      expect(back.exitCode, back.output).toBe(0);
    }
  });

  it('0002는 미리 준 초과 권한(직접 · PUBLIC · 파티션 · 열 · 스키마 CREATE · 기본 권한 · 마이그레이션 기록 · 백업 역할)을 회수하고 허용분만 준다 — 행은 그대로(리뷰 TP117-04)', async () => {
    const d = await freshDb('neodb_overgrant', 2);
    try {
      await d.o.db.transaction((tx) => insertAudit(tx, { act: '초과 권한 전 행' }));
      await d.o.pool.query("insert into iam.reserved_ids (id) values ('og-1')");
      const part = await firstPartition(d.s);
      // 0002 전에 누군가 준 초과 권한(슈퍼유저가 준 것은 소유 계정 이름으로 기록된다)
      await d.s.pool.query(`grant update, delete, truncate on audit.events to neodb_app;
        grant update, delete, truncate on ${part} to neodb_app;
        grant update, delete on all tables in schema audit to public;
        grant update (why) on audit.events to neodb_ro;
        grant update (act) on ${part} to neodb_app;
        grant create on schema audit to neodb_app;
        grant all on schema iam to public;
        grant update, delete on drizzle.__drizzle_migrations to neodb_app;
        grant select on all tables in schema iam to neodb_backup`);
      await d.o.pool.query(`alter default privileges for role neodb_owner in schema audit grant update, delete, truncate on tables to neodb_app;
        alter default privileges for role neodb_owner grant all on tables to neodb_app, public`);

      await migrate(d.o.db, { migrationsFolder: migrations });
      expect(await applied(d.o)).toBe(ALL_MIGRATIONS);
      const a = createDb(pg.uri('neodb_app', 'neodb_overgrant'), 1);
      try {
        await a.db.transaction((tx) => insertAudit(tx, { act: '0002 뒤 앱 행' }));
        await denied(a.pool.query("update audit.events set why = 'x'"));
        await denied(a.pool.query('delete from audit.events'));
        await denied(a.pool.query('truncate audit.events'));
        await denied(a.pool.query(`update ${part} set act = 'x'`)); // 열 권한도 회수
        await denied(a.pool.query(`delete from ${part}`));
        await denied(a.pool.query(`truncate ${part}`)); // 파티션 직접 TRUNCATE
        await denied(a.pool.query('create table audit.og_x (a int)'));
        await denied(a.pool.query('create table iam.og_x (a int)'));
        await denied(a.pool.query('update drizzle.__drizzle_migrations set created_at = 0'));
        // 기본 권한 — 0002 뒤 새로 만드는 달 파티션 · 표 · 함수에도 초과 권한이 붙지 않는다
        const future = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 5, 15));
        const [made] = await ensureAuditPartitions(a.db, future, 1);
        await denied(a.pool.query(`update audit.${made} set why = 'x'`));
        await denied(a.pool.query(`delete from audit.${made}`));
        await d.o.pool.query('create table iam.og_new (a int); create function audit.og_fn() returns int language sql as $$select 1$$');
        const p = (await d.s.pool.query(`select
            has_table_privilege('neodb_app', 'iam.og_new', 'UPDATE') as app_upd,
            has_table_privilege('neodb_app', 'iam.og_new', 'TRUNCATE') as app_trunc,
            has_function_privilege('neodb_app', 'audit.og_fn()', 'EXECUTE') as app_fn,
            has_function_privilege('neodb_ro', 'audit.og_fn()', 'EXECUTE') as ro_fn,
            has_column_privilege('neodb_ro', 'audit.events', 'why', 'UPDATE') as ro_col,
            has_table_privilege('neodb_backup', 'iam.users', 'SELECT') as bk_sel,
            has_schema_privilege('neodb_app', 'audit', 'CREATE') as app_create,
            (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(c.relacl) x
              where n.nspname in ('iam', 'audit', 'drizzle') and x.grantee = 0) as public_grants`)).rows[0];
        expect(p).toEqual({ app_upd: true, app_trunc: false, app_fn: false, ro_fn: false, ro_col: false, bk_sel: false, app_create: false, public_grants: 0 });
        const rows = (await d.o.pool.query("select (select count(*) from audit.events)::int as a, (select count(*) from iam.reserved_ids where id = 'og-1')::int as r")).rows[0];
        expect(rows).toEqual({ a: 2, r: 1 }); // 행은 그대로(0002 전 1 + 뒤 1)
      } finally { await a.pool.end(); }
    } finally { await d.end(); }
  });

  it('업무 역할이 다른 역할을 물려받으면(pg_write_all_data) 0002가 바꾸기 전에 이유를 보이며 멈추고, 초기화 SQL이 그 소속을 회수한다(리뷰 TP117-04)', async () => {
    const d = await freshDb('neodb_member', 2);
    try {
      await su.pool.query('grant pg_write_all_data to neodb_app');
      await expect(failText(migrate(d.o.db, { migrationsFolder: migrations })))
        .resolves.toMatch(/업무 역할이 다른 역할에 속해 있습니다\(neodb_app\(pg_write_all_data 소속\)\) — .*npm run db:roles/);
      expect(await applied(d.o)).toBe(2); // 한 트랜잭션 — 아무것도 바뀌지 않았다
      const r = await pg.psqlFile(INITDB_SQL[0]);
      expect(r.exitCode, r.output).toBe(0);
      expect(r.output).toMatch(/역할 소속 회수: pg_write_all_data ← neodb_app/);
      await migrate(d.o.db, { migrationsFolder: migrations });
      expect(await applied(d.o)).toBe(ALL_MIGRATIONS);
    } finally {
      await su.pool.query("do $$ begin if exists (select 1 from pg_auth_members where roleid = 'pg_write_all_data'::regrole and member = 'neodb_app'::regrole) then revoke pg_write_all_data from neodb_app; end if; end $$");
      await d.end();
    }
  });

  it('다른 역할이 준 초과 권한(소유 계정이 회수할 수 없는 것)이 남으면 0002가 끝 상태 점검에서 이유를 보이며 멈춘다 — 전부 되돌아간다(리뷰 TP117-04)', async () => {
    const d = await freshDb('neodb_chain', 2);
    try {
      await su.pool.query("do $$ begin if not exists (select 1 from pg_roles where rolname = 'neodb_it_eve') then create role neodb_it_eve nologin; end if; end $$");
      await d.o.pool.query('grant usage on schema audit to neodb_it_eve; grant update on audit.events to neodb_it_eve with grant option');
      const c = await d.s.pool.connect();
      try {
        await c.query('begin');
        await c.query('set local role neodb_it_eve');
        await c.query('grant update on audit.events to neodb_app'); // 준 역할 = neodb_it_eve
        await c.query('commit');
      } finally { c.release(); }
      await expect(failText(migrate(d.o.db, { migrationsFolder: migrations })))
        .resolves.toMatch(/허용 표 밖 권한이 남아 있습니다\(audit\.events: neodb_app UPDATE\(준 역할 neodb_it_eve\)\)/);
      expect(await applied(d.o)).toBe(2);
      const back = (await d.s.pool.query("select has_schema_privilege('neodb_app', 'audit', 'USAGE') as usage")).rows[0];
      expect(back).toEqual({ usage: false }); // 0002의 GRANT도 되돌아갔다
    } finally { await d.end(); }
  });

  // ── 수정 2(리뷰 TP117-09) — 허용 표의 권한은 모두 재부여 옵션(WITH GRANT OPTION) 없음이 기준 ──

  /** 업무 역할 4개(PUBLIC 포함)가 iam · audit · drizzle의 개체 · 기본 권한에 가진 재부여 옵션 수 */
  const regrantable = async (c: Conn) => (await c.pool.query<{ n: number }>(`
    with p(oid) as (select 0::oid union all select oid from pg_roles where rolname in ('neodb_app', 'neodb_ro', 'neodb_backup')),
    acl(a) as (
      select nspacl from pg_namespace where nspname in ('iam', 'audit', 'drizzle')
      union all select c.relacl from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('iam', 'audit', 'drizzle')
      union all select att.attacl from pg_attribute att join pg_class c on c.oid = att.attrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('iam', 'audit', 'drizzle')
      union all select f.proacl from pg_proc f join pg_namespace n on n.oid = f.pronamespace where n.nspname in ('iam', 'audit', 'drizzle')
      union all select defaclacl from pg_default_acl)
    select count(*)::int as n from acl, aclexplode(a) x where a is not null and x.is_grantable and x.grantee in (select oid from p)`)).rows[0]!.n;

  it('다른 역할 · 슈퍼유저 기본 권한이 준 재부여 옵션(WITH GRANT OPTION)이 허용 권한에 남으면 0002가 끝 상태 점검에서 멈춘다 — 전부 되돌아간다(리뷰 TP117-09)', async () => {
    const d = await freshDb('neodb_regrant', 2);
    try {
      await su.pool.query("do $$ begin if not exists (select 1 from pg_roles where rolname = 'neodb_it_eve') then create role neodb_it_eve nologin; end if; end $$");
      const seq = (await d.s.pool.query<{ s: string }>("select c.oid::regclass::text as s from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'audit' and c.relkind = 'S' order by 1 limit 1")).rows[0]!.s;
      const fn = 'audit.ensure_events_partition(timestamp with time zone)';
      // 소유 계정이 다른 역할(eve)에 재부여 옵션을 주고, eve가 업무 역할에 ‘허용 표 안의 권한’을 재부여 옵션과 함께 준다 — 준 역할이 eve라 소유 계정은 회수할 수 없다
      await d.o.pool.query(`grant usage on schema audit, iam to neodb_it_eve with grant option;
        grant select on audit.events to neodb_it_eve with grant option;
        grant usage on sequence ${seq} to neodb_it_eve with grant option;
        grant execute on function ${fn} to neodb_it_eve with grant option`);
      const asEve = async (sql: string) => {
        const c = await d.s.pool.connect();
        try { await c.query('begin'); await c.query('set local role neodb_it_eve'); await c.query(sql); await c.query('commit'); }
        catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
      };
      const asSuper = (sql: string) => d.s.pool.query(sql);
      const cases: Array<{ by: (sql: string) => Promise<unknown>; give: string; undo: string; why: RegExp }> = [
        { by: asEve, give: 'grant select on audit.events to neodb_app with grant option', undo: 'revoke select on audit.events from neodb_app',
          why: /허용 표 밖 권한이 남아 있습니다\(audit\.events: neodb_app SELECT WITH GRANT OPTION\(준 역할 neodb_it_eve\)\)/ },
        { by: asEve, give: 'grant usage on schema iam to neodb_ro with grant option', undo: 'revoke usage on schema iam from neodb_ro',
          why: /schema iam: neodb_ro USAGE WITH GRANT OPTION\(준 역할 neodb_it_eve\)/ },
        { by: asEve, give: `grant usage on sequence ${seq} to neodb_app with grant option`, undo: `revoke usage on sequence ${seq} from neodb_app`,
          why: /neodb_app USAGE WITH GRANT OPTION\(준 역할 neodb_it_eve\)/ },
        { by: asEve, give: `grant execute on function ${fn} to neodb_app with grant option`, undo: `revoke execute on function ${fn} from neodb_app`,
          why: /ensure_events_partition\(timestamp with time zone\): neodb_app EXECUTE WITH GRANT OPTION\(준 역할 neodb_it_eve\)/ },
        // 슈퍼유저가 자기 이름으로 건 기본 권한 — 소유 계정은 다른 역할의 기본 권한을 바꿀 수 없다
        { by: asSuper, give: 'alter default privileges for role neodb in schema audit grant select on tables to neodb_app with grant option',
          undo: 'alter default privileges for role neodb in schema audit revoke all on tables from neodb_app',
          why: /기본 권한\(만드는 역할 neodb · 스키마 audit · 표\): neodb_app SELECT WITH GRANT OPTION\(준 역할 neodb\)/ },
        // 재부여 옵션이 없어도 허용 표 밖이면 멈춘다(기본 권한도 같은 허용 표)
        { by: asSuper, give: 'alter default privileges for role neodb in schema audit grant update on tables to neodb_app',
          undo: 'alter default privileges for role neodb in schema audit revoke all on tables from neodb_app',
          why: /기본 권한\(만드는 역할 neodb · 스키마 audit · 표\): neodb_app UPDATE\(준 역할 neodb\)/ },
      ];
      for (const c of cases) {
        await c.by(c.give);
        const msg = await failText(migrate(d.o.db, { migrationsFolder: migrations }));
        expect(msg, c.give).toMatch(c.why);
        expect(msg, c.give).toMatch(/재부여 옵션.*아무것도 바꾸지 않았습니다/);
        expect(await applied(d.o), c.give).toBe(2); // 한 트랜잭션 — 기록되지 않았다
        const back = (await d.s.pool.query("select has_schema_privilege('neodb_app', 'audit', 'USAGE') as usage, has_table_privilege('neodb_app', 'audit.events', 'INSERT') as ins")).rows[0];
        expect(back, c.give).toEqual({ usage: false, ins: false }); // 0002의 GRANT도 되돌아갔다(아무것도 안 바뀜)
        await c.by(c.undo);
      }
      // 준 쪽에서 모두 회수하면 적용된다 — 허용 표와 같은 기본 권한(재부여 옵션 없는 SELECT)은 남아도 된다
      await asSuper('alter default privileges for role neodb in schema audit grant select on tables to neodb_app');
      await migrate(d.o.db, { migrationsFolder: migrations });
      expect(await applied(d.o)).toBe(ALL_MIGRATIONS);
      expect(await regrantable(d.s)).toBe(0);
    } finally { await d.end(); }
  }, 120_000);

  it('슈퍼유저 · 소유 계정이 준 재부여 옵션은 0002가 회수한다(소유 계정 이름으로 기록된다) — 허용분은 재부여 옵션 없이 다시 준다(리뷰 TP117-09)', async () => {
    const d = await freshDb('neodb_regrant_own', 2);
    try {
      const fn = 'audit.ensure_events_partition(timestamp with time zone)';
      await d.s.pool.query(`grant usage on schema iam, audit to neodb_app, neodb_ro with grant option;
        grant select, insert on audit.events to neodb_app with grant option;
        grant select on all tables in schema iam, audit to neodb_ro with grant option;
        grant usage on all sequences in schema iam, audit to neodb_app with grant option;
        grant select (act) on audit.events to neodb_ro with grant option;
        grant execute on function ${fn} to neodb_app with grant option;
        alter default privileges for role neodb_owner in schema iam, audit grant select on tables to neodb_app, neodb_ro with grant option;
        alter default privileges for role neodb_owner in schema audit grant usage on sequences to neodb_app with grant option;
        alter default privileges for role neodb_owner grant execute on functions to neodb_app with grant option`);
      expect(await regrantable(d.s)).toBeGreaterThan(8); // 0002 전에는 재부여 옵션이 있다
      await migrate(d.o.db, { migrationsFolder: migrations });
      expect(await applied(d.o)).toBe(ALL_MIGRATIONS);
      expect(await regrantable(d.s)).toBe(0);
      const p = (await d.s.pool.query(`select
          has_table_privilege('neodb_app', 'audit.events', 'SELECT') as sel,
          has_table_privilege('neodb_app', 'audit.events', 'SELECT WITH GRANT OPTION') as sel_regrant,
          has_schema_privilege('neodb_ro', 'iam', 'USAGE WITH GRANT OPTION') as usage_regrant,
          has_function_privilege('neodb_app', '${fn}', 'EXECUTE WITH GRANT OPTION') as fn_regrant`)).rows[0];
      expect(p).toEqual({ sel: true, sel_regrant: false, usage_regrant: false, fn_regrant: false });
      // 앱 역할은 받은 권한을 다른 역할에 다시 줄 수 없다
      const a = createDb(pg.uri('neodb_app', 'neodb_regrant_own'), 1);
      try {
        await a.pool.query('grant select on audit.events to neodb_backup'); // 재부여 옵션이 없으면 경고만 나고 아무것도 주지 않는다
        expect((await d.s.pool.query("select has_table_privilege('neodb_backup', 'audit.events', 'SELECT') as b")).rows[0]).toEqual({ b: false });
      } finally { await a.pool.end(); }
    } finally { await d.end(); }
  }, 60_000);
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
