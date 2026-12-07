import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { inspect } from 'node:util';
import { IT_ROLE_PASSWORDS, IT_SUPERUSER, startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb } from '../../src/index.js';

// T-P1-03b migrate · seed 스크립트를 실제 DB(Testcontainers)로 돌린다 — 성공 경로와 로그에 비밀번호가 없는지(리뷰 TP103b-04). 추적 ID 없음.
// T-P1-17: 역할을 만든 컨테이너 — 스크립트는 소유 주소(DATABASE_OWNER_URL)로만 붙고, db:roles는 두 번 실행해도 안전하다.
// 스크립트는 import하면 곧바로 main()을 돈다 — 환경 변수를 컨테이너 주소로 바꾸고, console · process.exit를 가로챈다(파일마다 vi.resetModules).

const SECRETS = [IT_SUPERUSER.password, ...Object.values(IT_ROLE_PASSWORDS)];

describe('migrate · seed · db:roles 스크립트 — 실제 DB(역할 컨테이너)', () => {
  let pg: RolePg;
  const saved: Record<string, string | undefined> = {};
  const KEYS = ['DATABASE_URL', 'DATABASE_OWNER_URL', 'NEODB_PG_CONTAINER', 'NEODB_PG_SUPERUSER'] as const;
  const logs: string[] = [];

  beforeAll(async () => {
    pg = await startRolePg('neodb_scripts');
    for (const k of KEYS) saved[k] = process.env[k];
    process.env.DATABASE_URL = pg.uri('neodb_app');
    process.env.DATABASE_OWNER_URL = pg.uri('neodb_owner');
  });
  afterAll(async () => {
    for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    await pg?.container.stop();
  });
  afterEach(() => { vi.restoreAllMocks(); });

  async function run(script: string, args: string[] = []) {
    logs.length = 0;
    const keep = (...a: unknown[]) => { logs.push(a.map((x) => (typeof x === 'string' ? x : inspect(x, { depth: 10, showHidden: true }))).join(' ')); };
    vi.spyOn(console, 'log').mockImplementation(keep);
    vi.spyOn(console, 'error').mockImplementation(keep);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    const argv = process.argv;
    process.argv = [argv[0]!, script, ...args];
    vi.resetModules();
    try { await import(`../../src/scripts/${script}.ts`); } finally { process.argv = argv; }
    return exit;
  }
  const text = () => logs.join('\n');

  it('migrate: 소유 주소(사용자 neodb_owner)를 비밀번호 없이 알리고 마이그레이션을 적용한다', async () => {
    const exit = await run('migrate');
    await vi.waitFor(() => expect(logs).toContain('마이그레이션을 적용했습니다'), { timeout: 60_000 });
    expect(logs[0]).toMatch(/^대상 DB: neodb_scripts \(.+, DATABASE_OWNER_URL · 사용자 neodb_owner\)$/);
    for (const s of SECRETS) expect(text()).not.toContain(s);
    expect(exit).not.toHaveBeenCalled();
  }, 90_000);

  it('seed: 최초 관리자를 만들고(감사 행 포함) 로그에 DB 비밀번호가 없다 — 만든 행은 앱 계정으로 읽힌다', async () => {
    const exit = await run('seed');
    await vi.waitFor(() => expect(text()).toMatch(/최초 관리자 admin를 만들었습니다/), { timeout: 60_000 });
    // 운영 시드는 이어서 공통표준 판을 적재한다(T-P2-101) — 끝날 때까지 기다린다(기다리지 않으면 다음 시험 · 컨테이너 정지가 적재 연결을 끊는다)
    await vi.waitFor(() => expect(text()).toMatch(/공통표준 판 2025\.11을 적재했습니다 — 단어 3,284 · 용어 13,176/), { timeout: 120_000 });
    for (const s of SECRETS) expect(text()).not.toContain(s);
    expect(exit).not.toHaveBeenCalled();
    const app = createDb(pg.uri('neodb_app'), 1);
    try {
      expect((await app.pool.query("select count(*)::int as n from iam.users where id = 'admin'")).rows[0].n).toBe(1);
      expect((await app.pool.query("select count(*)::int as n from audit.events where act = '최초 관리자 발급'")).rows[0].n).toBe(1);
      expect((await app.pool.query('select count(*)::int as n from dict.terms')).rows[0].n).toBe(13176);
    } finally { await app.pool.end(); }
  }, 180_000);

  it('migrate: 소유 주소가 앱 계정을 가리키면 사전 점검이 이유를 보이며 멈춘다(종료 코드 1)', async () => {
    process.env.DATABASE_OWNER_URL = pg.uri('neodb_app');
    try {
      const exit = await run('migrate');
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1), { timeout: 30_000 });
      expect(text()).toMatch(/소유 계정 neodb_owner로 붙어야 합니다\(지금 neodb_app\)/);
      for (const s of SECRETS) expect(text()).not.toContain(s);
    } finally { process.env.DATABASE_OWNER_URL = pg.uri('neodb_owner'); }
  }, 60_000);

  it('db:roles: 시험 컨테이너에 두 번 실행해도 안전하다(있는 역할은 건너뜀 · 비밀번호 그대로) · --reset-passwords일 때만 다시 맞춘다 · 비밀번호는 로그 · 명령 인자에 없다', async () => {
    process.env.NEODB_PG_CONTAINER = pg.name;
    process.env.NEODB_PG_SUPERUSER = IT_SUPERUSER.user;
    for (let i = 0; i < 2; i++) {
      const exit = await run('roles');
      expect(exit, text()).not.toHaveBeenCalled();
      expect(text()).toMatch(/역할 맞추기 대상: DB neodb_scripts/);
      expect(text()).toMatch(/역할 neodb_owner: 이미 있음 — 속성 다시 맞춤 · 비밀번호 그대로/); // 리뷰 TP117-02 — 넘긴 값이 있어도
      expect(text()).toMatch(/역할 neodb_ro: 이미 있음 — 속성 다시 맞춤 · 비밀번호 그대로/);
      expect(text()).not.toMatch(/already been granted/); // 다시 실행해도 잡음 없이
      expect(text()).toMatch(/DB neodb_scripts: 소유 neodb_owner · 업무 역할 CONNECT만 · 소유를 옮긴 개체 0개/);
      expect(text()).toMatch(/역할 · 소유 · 접속 권한을 맞췄습니다\(DB neodb_scripts\)/);
      for (const s of SECRETS) expect(text()).not.toContain(s);
    }
    const reset = await run('roles', ['--reset-passwords']);
    expect(reset, text()).not.toHaveBeenCalled();
    expect(text()).toMatch(/역할 neodb_owner: 이미 있음 — 속성 다시 맞춤 · 비밀번호 다시 맞춤/);
    expect(text()).toMatch(/역할 neodb_ro: 이미 있음 — 속성 다시 맞춤 · 비밀번호 다시 맞춤/); // 컨테이너 환경 변수(compose와 같은 방식)
    for (const s of SECRETS) expect(text()).not.toContain(s);
    const app = createDb(pg.uri('neodb_app'), 1); // 앱 비밀번호가 주소 값 그대로 맞춰져 붙는다
    try { expect((await app.pool.query('select current_user as u')).rows[0].u).toBe('neodb_app'); } finally { await app.pool.end(); }
  }, 120_000);

  it('db:roles: 대상 DB를 정할 수 없으면 이유를 보이며 실패한다(종료 코드 1)', async () => {
    const keep = process.env.DATABASE_OWNER_URL;
    delete process.env.DATABASE_OWNER_URL;
    try {
      const exit = await run('roles');
      expect(exit).toHaveBeenCalledWith(1);
      expect(text()).toMatch(/대상 DB를 정할 수 없습니다/);
    } finally { process.env.DATABASE_OWNER_URL = keep; }
  });

  it('db:roles: 주소가 개발 컨테이너가 아닌 서버 · 컨테이너에 없는 DB · 시스템 DB를 가리키면 첫 SQL 전에 멈춘다 — 역할이 그대로(리뷰 TP117-03)', async () => {
    process.env.NEODB_PG_CONTAINER = pg.name;
    process.env.NEODB_PG_SUPERUSER = IT_SUPERUSER.user;
    const su = createDb(pg.superUri(), 1);
    const keep = process.env.DATABASE_OWNER_URL;
    const u = new URL(pg.uri('neodb_owner'));
    const at = (host: string, port: string, db: string) => `postgres://neodb_owner:${IT_ROLE_PASSWORDS.neodb_owner}@${host}:${port}/${db}`;
    const otherPort = String(Number(u.port) >= 65535 ? 65534 : Number(u.port) + 1);
    const cases: Array<{ url: string; args?: string[]; why: RegExp }> = [
      { url: at(u.hostname, otherPort, 'neodb_scripts'), why: new RegExp(`서버\\(${u.hostname}:${otherPort}\\)가 개발 컨테이너 ${pg.name}`) },
      { url: at('db.example', u.port, 'neodb_scripts'), why: /서버\(db\.example:\d+\)가 개발 컨테이너/ },
      { url: at(u.hostname, u.port, 'neodb_nope'), why: /DB neodb_nope이\(가\) 컨테이너 .*에 없습니다/ },
      { url: keep!, args: ['--db', 'template1'], why: /시스템 DB\(.*\)는 대상이 될 수 없습니다/ },
    ];
    try {
      await su.pool.query('alter role neodb_backup createdb'); // 10-roles.sql이 돌면 NOCREATEDB로 되돌린다 — 첫 SQL이 돌지 않았다는 표시
      for (const c of cases) {
        process.env.DATABASE_OWNER_URL = c.url;
        const exit = await run('roles', c.args);
        expect(exit, text()).toHaveBeenCalledWith(1);
        expect(text()).toMatch(c.why);
        expect(text()).toMatch(/아무것도 바꾸지 않았습니다/);
        expect(text()).not.toMatch(/— 10-roles.sql/);
        for (const s of SECRETS) expect(text()).not.toContain(s);
        const r = await su.pool.query<{ c: boolean }>("select rolcreatedb as c from pg_roles where rolname = 'neodb_backup'");
        expect(r.rows[0]!.c, c.url).toBe(true);
      }
    } finally {
      process.env.DATABASE_OWNER_URL = keep;
      await su.pool.query('alter role neodb_backup nocreatedb');
      await su.pool.end();
    }
  }, 60_000);

  it('db:roles: 주소에 host · port · options 쿼리 매개변수나 소켓 경로가 있으면 첫 SQL 전에 멈춘다(종료 코드 1) — 역할이 그대로(리뷰 TP117-07)', async () => {
    process.env.NEODB_PG_CONTAINER = pg.name;
    process.env.NEODB_PG_SUPERUSER = IT_SUPERUSER.user;
    const su = createDb(pg.superUri(), 1);
    const keep = process.env.DATABASE_OWNER_URL!; // 본문은 이 컨테이너 · 이 DB를 가리킨다 — 쿼리만 다른 곳을 가리킨다
    const u = new URL(keep);
    const otherPort = String(Number(u.port) >= 65535 ? 65534 : Number(u.port) + 1);
    const pw = IT_ROLE_PASSWORDS.neodb_owner;
    const cases: Array<{ url: string; why: RegExp }> = [
      { url: `${keep}?host=db.example`, why: /쿼리 매개변수\(host\)/ },
      { url: `${keep}?port=${otherPort}`, why: /쿼리 매개변수\(port\)/ },
      { url: `${keep}?options=-c%20role%3Dneodb`, why: /쿼리 매개변수\(options\)/ },
      { url: `postgres://neodb_owner:${pw}@%2Fvar%2Frun%2Fpostgresql/neodb_scripts`, why: /소켓 경로/ },
      { url: `postgres://neodb_owner:${pw}@/neodb_scripts?host=/var/run/postgresql`, why: /소켓 경로/ },
      { url: 'socket:/var/run/postgresql?db=neodb_scripts', why: /소켓 경로/ },
    ];
    try {
      await su.pool.query('alter role neodb_backup createdb'); // 10-roles.sql이 돌면 NOCREATEDB로 되돌린다 — 첫 SQL이 돌지 않았다는 표시
      const before = (await su.pool.query<{ s: string }>("select md5(string_agg(rolname || rolcreatedb::text || rolcanlogin::text || coalesce(rolpassword, ''), ',' order by rolname)) as s from pg_authid where rolname like 'neodb_%'")).rows[0]!.s;
      for (const c of cases) {
        process.env.DATABASE_OWNER_URL = c.url;
        const exit = await run('roles');
        expect(exit, text()).toHaveBeenCalledWith(1);
        expect(text(), c.url).toMatch(c.why);
        expect(text()).toMatch(/아무것도 바꾸지 않았습니다/);
        expect(text()).not.toMatch(/역할 맞추기 대상:/); // 계획 단계에서 멈췄다 — docker 호출 전
        expect(text()).not.toMatch(/— 10-roles.sql/);
        for (const s of SECRETS) expect(text()).not.toContain(s);
        const after = (await su.pool.query<{ s: string }>("select md5(string_agg(rolname || rolcreatedb::text || rolcanlogin::text || coalesce(rolpassword, ''), ',' order by rolname)) as s from pg_authid where rolname like 'neodb_%'")).rows[0]!.s;
        expect(after, c.url).toBe(before); // 역할 속성 · 비밀번호 그대로(아무것도 안 바뀜)
      }
    } finally {
      process.env.DATABASE_OWNER_URL = keep;
      await su.pool.query('alter role neodb_backup nocreatedb');
      await su.pool.end();
    }
  }, 60_000);
});
