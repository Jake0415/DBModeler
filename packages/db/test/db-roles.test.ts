import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Client } from 'pg';
import { describeDbTarget, formatDbError, ownerDbUrl } from '../src/index.js';
import { DB_ROLES, ROLE_PASSWORD_ENV, checkRolesTarget, planRoles } from '../src/roles.js';

// T-P1-17 DB 역할 · 설정(인프라 03 §6.1 · §14 I-03) 단위 시험 — 추적 ID 없음(01-task-list T-P1-17 행에 ID 없음)
// 실제 권한(거부 · 허용)은 통합 시험 test/integration/db-roles.integration.ts가 본다.

const root = new URL('../../../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8');

describe('소유 주소 고르기 — 마이그레이션 · 시드는 DATABASE_OWNER_URL만', () => {
  const OWNER = 'postgres://neodb_owner:owner-pw-1@localhost:55432/neodb_wt';
  const APP = 'postgres://neodb_app:app-pw-1@localhost:55432/neodb_wt';

  it('DATABASE_OWNER_URL이 있으면 그 주소를 쓴다', () => {
    expect(ownerDbUrl({ DATABASE_OWNER_URL: OWNER, DATABASE_URL: APP })).toBe(OWNER);
  });

  it('없으면 DATABASE_URL(앱 계정)로 넘어가지 않고 이유를 보이며 실패한다', () => {
    expect(() => ownerDbUrl({ DATABASE_URL: APP })).toThrow(/DATABASE_OWNER_URL이 없습니다/);
    expect(() => ownerDbUrl({ DATABASE_URL: APP })).toThrow(/DATABASE_URL\(앱 계정\)로 넘어가지 않습니다/);
    expect(() => ownerDbUrl({})).toThrow(/worktree-env\.ps1/);
    expect(() => ownerDbUrl({ DATABASE_OWNER_URL: '  ' })).toThrow(/DATABASE_OWNER_URL이 없습니다/);
  });

  it('형식이 틀리면 원문(비밀번호) 없이 실패한다', () => {
    let msg = '';
    try { ownerDbUrl({ DATABASE_OWNER_URL: 'postgres://neodb_owner:bad pw%%@/x' }); } catch (e) { msg = (e as Error).message; }
    expect(msg).toMatch(/DATABASE_OWNER_URL 형식이 올바르지 않습니다/);
    expect(msg).not.toContain('bad pw');
  });

  it('대상 DB 알림은 소유 주소 변수 이름과 사용자를 비밀번호 없이 알린다', () => {
    const line = describeDbTarget({ DATABASE_OWNER_URL: OWNER }, 'DATABASE_OWNER_URL');
    expect(line).toBe('대상 DB: neodb_wt (localhost:55432, DATABASE_OWNER_URL · 사용자 neodb_owner)');
    expect(line).not.toContain('owner-pw-1');
  });

  it('DATABASE_URL 알림은 이전 형식 그대로다', () => {
    expect(describeDbTarget({ DATABASE_URL: APP })).toBe('대상 DB: neodb_wt (localhost:55432, DATABASE_URL)');
  });

  it('실패 로그는 소유 주소의 비밀번호도 가린다', () => {
    const e = new Error(`connect failed ${OWNER} pw=owner-pw-1`);
    const out = formatDbError(e, { DATABASE_OWNER_URL: OWNER, DATABASE_URL: APP });
    expect(out).not.toContain('owner-pw-1');
    expect(out).toContain('postgres://neodb_owner:***@localhost:55432/neodb_wt');
  });

  it('migrate · seed · seed:test 스크립트는 소유 주소를 쓴다(DATABASE_URL 기본값으로 붙지 않는다)', () => {
    // seed:test 판정 · 본문은 src/test-accounts.ts(리뷰 TP117-06 — 스크립트는 runSeedTest를 부르기만 한다)
    for (const f of ['scripts/migrate', 'scripts/seed', 'test-accounts']) {
      const src = read(`packages/db/src/${f}.ts`);
      expect(src, f).toMatch(/ownerDbUrl\((env)?\)/);
      expect(src, f).toMatch(/describeDbTarget\((process\.env|env), 'DATABASE_OWNER_URL'\)/);
      expect(src, f).not.toMatch(/createDb\(undefined/);
    }
    expect(read('packages/db/src/scripts/seed-test.ts')).toMatch(/runSeedTest\(process\.argv, process\.env\)/);
  });

  it('실패 로그는 역할 비밀번호 변수 4개(NEODB_*_PASSWORD)의 값도 가린다(리뷰 TP117-05)', () => {
    const env = { NEODB_OWNER_PASSWORD: 'own-Secret-1', NEODB_APP_PASSWORD: 'app-Secret-2', NEODB_RO_PASSWORD: 'ro-Secret-3', NEODB_BACKUP_PASSWORD: 'bk-Secret-4' };
    const e = new Error('docker exec 실패(종료 코드 3): ERROR:  x\nCONTEXT:  SQL statement "ALTER ROLE neodb_app PASSWORD \'app-Secret-2\'"', {
      cause: new Error('own-Secret-1 · ro-Secret-3 · bk-Secret-4'),
    });
    const out = formatDbError(e, env);
    for (const v of Object.values(env)) expect(out).not.toContain(v);
    expect(out).toContain("ALTER ROLE neodb_app PASSWORD '***'");
  });
});

describe('역할 맞추기 스크립트(db:roles) 계획', () => {
  const env = {
    DATABASE_OWNER_URL: 'postgres://neodb_owner:o-pw@localhost:55432/neodb_wt_1',
    DATABASE_URL: 'postgres://neodb_app:a-pw@localhost:55432/neodb_wt_1',
  };

  it('역할 4개와 비밀번호 환경 변수 이름(§6.1 표)', () => {
    expect(DB_ROLES).toEqual(['neodb_owner', 'neodb_app', 'neodb_ro', 'neodb_backup']);
    expect(ROLE_PASSWORD_ENV).toEqual({
      neodb_owner: 'NEODB_OWNER_PASSWORD', neodb_app: 'NEODB_APP_PASSWORD', neodb_ro: 'NEODB_RO_PASSWORD', neodb_backup: 'NEODB_BACKUP_PASSWORD',
    });
  });

  it('대상 DB는 --db 또는 DATABASE_OWNER_URL, 비밀번호는 두 주소에서(명령 인자에는 비밀번호가 없다)', () => {
    const p = planRoles([], env);
    expect(p).toMatchObject({ db: 'neodb_wt_1', container: 'neodb-dev-postgres', superuser: 'neodb' });
    expect(p.passwords).toEqual({ NEODB_OWNER_PASSWORD: 'o-pw', NEODB_APP_PASSWORD: 'a-pw' });
    expect(planRoles(['--db', 'neodb'], env).db).toBe('neodb');
    const args = p.psqlArgs('/tmp/x.sql');
    expect(args).toEqual(['exec', '-e', 'PGCLIENTENCODING=UTF8', '-e', 'NEODB_OWNER_PASSWORD', '-e', 'NEODB_APP_PASSWORD',
      'neodb-dev-postgres', 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'neodb', '-d', 'neodb_wt_1', '-f', '/tmp/x.sql']);
    expect(args.join(' ')).not.toMatch(/o-pw|a-pw/);
  });

  it('NEODB_*_PASSWORD 환경 변수가 주소보다 우선하고, 주소 사용자가 그 역할이 아니면 비밀번호를 가져오지 않는다', () => {
    const p = planRoles([], { ...env, DATABASE_URL: 'postgres://neodb:su@localhost:55432/neodb_wt_1', NEODB_OWNER_PASSWORD: 'env-o', NEODB_RO_PASSWORD: 'env-r' });
    expect(p.passwords).toEqual({ NEODB_OWNER_PASSWORD: 'env-o', NEODB_RO_PASSWORD: 'env-r' });
  });

  it('컨테이너 · 슈퍼유저는 환경 변수로 바꿀 수 있다(시험 컨테이너)', () => {
    const p = planRoles([], { ...env, NEODB_PG_CONTAINER: 'tc-123', NEODB_PG_SUPERUSER: 'su' });
    expect(p).toMatchObject({ container: 'tc-123', superuser: 'su' });
  });

  it('대상 DB를 정할 수 없거나 이름이 이상하면 이유를 보이며 실패한다', () => {
    expect(() => planRoles([], { DATABASE_URL: env.DATABASE_URL })).toThrow(/대상 DB를 정할 수 없습니다/);
    expect(() => planRoles(['--db'], env)).toThrow(/--db 뒤에 DB 이름/);
    expect(() => planRoles(['--db', 'x;drop'], env)).toThrow(/DB 이름이 올바르지 않습니다/);
    expect(() => planRoles(['--what'], env)).toThrow(/알 수 없는 인자/);
  });

  it('있는 역할의 비밀번호는 바꾸지 않는다 — --reset-passwords일 때만 다시 맞춤 변수를 넘긴다(리뷰 TP117-02)', () => {
    const p = planRoles([], env);
    expect(p.resetPasswords).toBe(false);
    expect(p.psqlArgs('/x').join(' ')).not.toContain('NEODB_RESET_ROLE_PASSWORDS');
    const r = planRoles(['--reset-passwords', '--db', 'neodb'], env);
    expect(r.resetPasswords).toBe(true);
    const args = r.psqlArgs('/x');
    expect(args.slice(0, args.indexOf('neodb-dev-postgres'))).toContain('NEODB_RESET_ROLE_PASSWORDS=1');
  });

  it('시스템 DB(postgres · template0 · template1)는 대상이 될 수 없다 — 첫 SQL 전에 멈춘다(리뷰 TP117-03)', () => {
    for (const d of ['postgres', 'template0', 'template1', 'Postgres']) {
      expect(() => planRoles(['--db', d], env), d).toThrow(/시스템 DB\(.*\)는 대상이 될 수 없습니다 — 아무것도 바꾸지 않았습니다/);
    }
    expect(() => planRoles([], { DATABASE_OWNER_URL: 'postgres://neodb_owner:x@localhost:55432/template1' })).toThrow(/시스템 DB/);
  });

  it('주소에서 DB를 읽었으면 그 호스트 · 포트가 개발 컨테이너의 공개 포트와 같고 DB가 있어야 한다(리뷰 TP117-03)', () => {
    const ok = { published: ['0.0.0.0:55432', '[::]:55432'], dbExists: true };
    const p = planRoles([], env);
    expect(p.target).toEqual({ from: 'DATABASE_OWNER_URL', host: 'localhost', port: '55432' });
    expect(() => checkRolesTarget(p, ok)).not.toThrow();
    expect(() => checkRolesTarget(planRoles([], { DATABASE_OWNER_URL: 'postgres://neodb_owner:x@127.0.0.1:55432/neodb_wt_1' }), ok)).not.toThrow();
    expect(() => checkRolesTarget(planRoles([], { DATABASE_OWNER_URL: 'postgres://neodb_owner:x@[::1]:55432/neodb_wt_1' }), ok)).not.toThrow();

    const remote = planRoles([], { DATABASE_OWNER_URL: 'postgres://neodb_owner:x@db.example:55432/neodb_wt_1' });
    expect(() => checkRolesTarget(remote, ok)).toThrow(/DATABASE_OWNER_URL이 가리키는 서버\(db\.example:55432\)가 개발 컨테이너 neodb-dev-postgres\(localhost:55432\)가 아닙니다.*아무것도 바꾸지 않았습니다/);
    const otherPort = planRoles([], { DATABASE_OWNER_URL: 'postgres://neodb_owner:x@localhost/neodb_wt_1' });
    expect(otherPort.target).toEqual({ from: 'DATABASE_OWNER_URL', host: 'localhost', port: '5432' });
    expect(() => checkRolesTarget(otherPort, ok)).toThrow(/서버\(localhost:5432\)가 개발 컨테이너/);
    expect(() => checkRolesTarget(p, { published: [], dbExists: true })).toThrow(/개발 컨테이너 neodb-dev-postgres\(공개 포트 없음\)/);
    expect(() => checkRolesTarget(p, { published: ['0.0.0.0:55432'], dbExists: false })).toThrow(/DB neodb_wt_1이\(가\) 컨테이너 neodb-dev-postgres에 없습니다.*아무것도 바꾸지 않았습니다/);

    // --db는 컨테이너 안 DB를 직접 고른 것 — 주소 대조는 없고, DB가 있는지만 본다
    const byArg = planRoles(['--db', 'neodb'], { DATABASE_OWNER_URL: 'postgres://neodb_owner:x@db.example:5432/prod' });
    expect(byArg.target).toEqual({ from: '--db' });
    expect(() => checkRolesTarget(byArg, { published: [], dbExists: true })).not.toThrow();
    expect(() => checkRolesTarget(byArg, { published: [], dbExists: false })).toThrow(/DB neodb이\(가\) 컨테이너/);
  });

  // ── 수정 2(리뷰 TP117-07) — 실제 연결(node-postgres)은 쿼리 매개변수 host · port와 소켓 경로를 주소 본문보다 우선한다 ──
  const LOCAL = 'postgres://neodb_owner:o-pw@localhost:55432/neodb_wt_1';
  const planError = (url: string): string => {
    try { planRoles([], { DATABASE_OWNER_URL: url }); } catch (e) { return (e as Error).message; }
    return '';
  };

  it('주소에 접속 대상 · 세션을 바꾸는 쿼리 매개변수나 소켓 경로가 있으면 계획 단계(첫 SQL · docker 호출 전)에서 멈춘다(리뷰 TP117-07)', () => {
    const bad: Array<[string, RegExp]> = [
      [`${LOCAL}?host=db.example`, /쿼리 매개변수\(host\)/],
      [`${LOCAL}?port=5432`, /쿼리 매개변수\(port\)/],
      [`${LOCAL}?hostaddr=10.0.0.9`, /쿼리 매개변수\(hostaddr\)/],
      [`${LOCAL}?options=-c%20role%3Dneodb`, /쿼리 매개변수\(options\)/],
      [`${LOCAL}?dbname=prod&database=prod&db=prod`, /쿼리 매개변수\(dbname · database · db\)/],
      [`${LOCAL}?user=neodb&password=q-pw`, /쿼리 매개변수\(user · password\)/],
      [`${LOCAL}?sslmode=disable&service=prod`, /쿼리 매개변수\(service\)/], // 모르는 것 · 허용 목록 밖은 모두
      [`${LOCAL}?host=%2Fvar%2Frun%2Fpostgresql`, /소켓 경로/],
      ['postgres://neodb_owner:o-pw@%2Fvar%2Frun%2Fpostgresql/neodb_wt_1', /소켓 경로/],
      ['postgres:///neodb_wt_1?host=/var/run/postgresql', /소켓 경로/],
      ['postgres://neodb_owner:o-pw@/neodb_wt_1?host=/var/run/postgresql', /소켓 경로/], // 호스트 칸이 빈 주소 — 드라이버만 읽는다
      ['socket:/var/run/postgresql?db=neodb_wt_1', /소켓 경로/],
    ];
    for (const [url, why] of bad) {
      const msg = planError(url);
      expect(msg, url).toMatch(why);
      expect(msg, url).toMatch(/^DATABASE_OWNER_URL.*아무것도 바꾸지 않았습니다.*--db <이름>/);
      expect(msg, url).not.toMatch(/o-pw|q-pw/); // 값은 보이지 않는다(이름만)
    }
    // 드라이버만 읽는 주소(호스트 칸이 빔)는 쿼리를 대조할 수 없다 — 대상을 정하지 못한 것으로 멈춘다
    expect(planError('postgres://neodb_owner:o-pw@/neodb_wt_1?host=db.example')).toMatch(/대상 DB를 정할 수 없습니다/);
    // 대상 · 세션을 바꾸지 않는 매개변수는 받는다
    expect(planRoles([], { DATABASE_OWNER_URL: `${LOCAL}?sslmode=disable&application_name=roles&connect_timeout=5` }).target)
      .toEqual({ from: 'DATABASE_OWNER_URL', host: 'localhost', port: '55432' });
    // --db는 컨테이너 안 DB를 직접 고른 것 — 주소를 대상으로 쓰지 않으므로 쿼리가 있어도 대조하지 않는다
    expect(planRoles(['--db', 'neodb'], { DATABASE_OWNER_URL: `${LOCAL}?host=db.example` }).target).toEqual({ from: '--db' });
  });

  it('대조를 통과한 주소는 실제 연결(node-postgres)이 읽는 호스트 · 포트 · DB도 이 컨테이너다 — 같은 해석(리뷰 TP117-07)', () => {
    const found = { published: ['0.0.0.0:55432', '[::]:55432'], dbExists: true };
    const urls = [
      LOCAL, 'postgres://neodb_owner:x@127.0.0.1:55432/neodb_wt_1', 'postgres://neodb_owner:x@[::1]:55432/neodb_wt_1',
      `${LOCAL}?sslmode=disable`, 'postgresql://neodb_owner:x@localhost:55432/neodb%5Fwt_1',
      `${LOCAL}#?host=db.example`, // # 뒤는 드라이버도 버린다 — 실제 연결도 이 컨테이너
      `${LOCAL}?host=db.example`, `${LOCAL}?port=6000`, `${LOCAL}?host=127.0.0.1&port=6000`, `${LOCAL}?options=-c%20search_path%3Dx`,
      `${LOCAL}?hostaddr=10.0.0.9`, `${LOCAL}?HOST=db.example`, `${LOCAL}&host=db.example`,
      'postgres://neodb_owner:x@%2Fvar%2Frun%2Fpostgresql/neodb_wt_1', 'postgres:///neodb_wt_1?host=/var/run/postgresql',
      'socket:/var/run/postgresql?db=neodb_wt_1', 'postgres://neodb_owner:x@db.example:55432/neodb_wt_1',
      'postgres://neodb_owner:x@localhost:55432@db.example:55432/neodb_wt_1', 'postgres://neodb_owner:x@localhost:55432/neodb_wt_1%3Fhost=db.example',
    ];
    const passed: string[] = [];
    for (const url of urls) {
      let plan: ReturnType<typeof planRoles>;
      try { plan = planRoles([], { DATABASE_OWNER_URL: url }); checkRolesTarget(plan, found); } catch { continue; }
      passed.push(url);
      const real = new Client({ connectionString: url }); // 연결하지 않는다 — 드라이버가 읽은 값만
      expect(['localhost', '127.0.0.1', '::1'], url).toContain(real.host);
      expect(real.port, url).toBe(55432);
      expect(real.database, url).toBe(plan.db);
      expect((real as unknown as { connectionParameters: { options?: string } }).connectionParameters.options, url).toBeUndefined();
    }
    expect(passed).toEqual(urls.slice(0, 6)); // 통과하는 것은 앞 6개뿐 — 나머지는 모두 멈춘다
  });

  describe('주소에 포트가 없을 때', () => {
    afterEach(() => { vi.unstubAllEnvs(); });
    it('드라이버와 같이 PGPORT → 5432 순서로 읽어 대조한다(리뷰 TP117-07)', () => {
      const url = 'postgres://neodb_owner:x@localhost/neodb_wt_1';
      vi.stubEnv('PGPORT', '');
      expect(planRoles([], { DATABASE_OWNER_URL: url }).target).toEqual({ from: 'DATABASE_OWNER_URL', host: 'localhost', port: '5432' });
      vi.stubEnv('PGPORT', '55432'); // 실제 연결은 55432로 간다
      expect(planRoles([], { DATABASE_OWNER_URL: url }).target).toEqual({ from: 'DATABASE_OWNER_URL', host: 'localhost', port: '55432' });
    });
  });
});

describe('개발 환경 설정 — 같은 역할 · 같은 값(한 곳이 바뀌면 다른 곳도)', () => {
  const compose = read('infra/docker-compose.dev.yml');
  const example = read('.env.example');
  const ps1 = read('scripts/worktree-env.ps1');
  const pw = (name: string) => new RegExp(`^\\s*${name}:\\s*(\\S+)\\s*$`, 'm').exec(compose)?.[1];

  it('compose: 역할 비밀번호 환경 변수 4개 · 초기화 SQL · 설정 파일을 컨테이너에 넣는다', () => {
    for (const v of Object.values(ROLE_PASSWORD_ENV)) expect(pw(v), v).toMatch(/^neodb-[a-z]+-dev$/);
    expect(compose).toMatch(/\.\/postgres\/initdb:\/docker-entrypoint-initdb\.d:ro/);
    expect(compose).toMatch(/\.\/postgres\/postgresql\.dev\.conf:\/etc\/postgresql\/postgresql\.conf:ro/);
    expect(compose).toMatch(/config_file=\/etc\/postgresql\/postgresql\.conf/);
  });

  it('.env.example: 앱 주소는 neodb_app, 소유 주소는 neodb_owner — 비밀번호가 compose와 같다', () => {
    const app = /^DATABASE_URL=(.+)$/m.exec(example)?.[1] ?? '';
    const owner = /^DATABASE_OWNER_URL=(.+)$/m.exec(example)?.[1] ?? '';
    expect(new URL(app).username).toBe('neodb_app');
    expect(new URL(app).password).toBe(pw('NEODB_APP_PASSWORD'));
    expect(new URL(owner).username).toBe('neodb_owner');
    expect(new URL(owner).password).toBe(pw('NEODB_OWNER_PASSWORD'));
  });

  // ps1은 시험 도구 밖이라 글로 본다 — 실제 동작(넘긴 값이 있는 역할 비밀번호를 바꾸지 않음)은 같은 SQL을 통합 시험이 본다
  it('worktree-env.ps1: 있는 역할 비밀번호는 그대로 — -ResetRolePasswords일 때만 다시 맞춤 변수를 넘기고, 오류 출력에서 역할 비밀번호를 가린다(리뷰 TP117-02 · 05)', () => {
    expect(ps1).toMatch(/\[switch\]\$ResetRolePasswords/);
    expect(ps1).toMatch(/if \(\$ResetRolePasswords\) \{ \$setupArgs \+= '-ResetRolePasswords' \}/);
    expect(ps1).toMatch(/if \(\$resetPw\) \{ \$argv \+= @\('-e', 'NEODB_RESET_ROLE_PASSWORDS=1'\) \}/);
    expect(ps1).toMatch(/Invoke-PsqlFile '10-roles\.sql' 'postgres' \$ResetRolePasswords/);
    expect(ps1).toMatch(/Invoke-PsqlFile '20-database\.sql' \$db\s*$/m);
    expect(ps1).toMatch(/throw "초기화 SQL 실패\(.*\): \$\(Hide-RoleSecrets \$r\.Err\)"/);
  });

  it('worktree-env.ps1: 같은 비밀번호 · 두 주소 · 초기화 SQL 두 개 · 새 DB 소유 neodb_owner', () => {
    for (const [role, v] of Object.entries(ROLE_PASSWORD_ENV)) {
      expect(ps1, role).toContain(`'${v}' = '${pw(v)}'`);
    }
    expect(ps1).toMatch(/DATABASE_OWNER_URL = \$ownerUrl/);
    expect(ps1).toMatch(/neodb_app:/);
    expect(ps1).toContain('10-roles.sql');
    expect(ps1).toContain('20-database.sql');
    expect(ps1).toMatch(/CREATE DATABASE `"\$db`" OWNER neodb_owner/);
  });

  it('루트 package.json에 db:roles 스크립트가 있고, 인자(--db · --reset-passwords)를 스크립트까지 넘긴다', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    // 끝의 `--`가 없으면 `npm run db:roles -- --reset-passwords`의 인자를 안쪽 npm이 자기 설정으로 삼켜 스크립트에 닿지 않는다(수정 1에서 발견)
    expect(pkg.scripts['db:roles']).toBe('npm run roles -w @neodb/db --');
    const dbPkg = JSON.parse(read('packages/db/package.json')) as { scripts: Record<string, string> };
    expect(dbPkg.scripts.roles).toMatch(/node --env-file-if-exists=\.\.\/\.\.\/\.env dist\/scripts\/roles\.js/);
  });
});

describe('postgresql.conf — 운영 값은 §6.1, 개발은 낮춘 값', () => {
  const conf = (f: string) => Object.fromEntries(read(`infra/postgres/${f}`).split(/\r?\n/)
    .map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean)
    .map((l) => { const m = /^([a-z_]+)\s*=\s*(.+)$/.exec(l); if (!m) throw new Error(`설정 줄 형식: ${l}`); return [m[1], m[2].replace(/^'(.*)'$/, '$1')]; }));

  it('운영: §6.1 시작 설정 그대로', () => {
    expect(conf('postgresql.conf')).toMatchObject({
      listen_addresses: '*', shared_buffers: '8GB', effective_cache_size: '20GB', work_mem: '32MB', maintenance_work_mem: '1GB',
      max_connections: '100', wal_level: 'replica', archive_mode: 'on', max_wal_size: '4GB', checkpoint_timeout: '15min',
      log_min_duration_statement: '500ms', password_encryption: 'scram-sha-256',
    });
  });

  it('개발: 같은 키에 낮춘 메모리 · 보관(archive) 끔', () => {
    const dev = conf('postgresql.dev.conf');
    expect(dev).toMatchObject({ listen_addresses: '*', archive_mode: 'off', wal_level: 'replica', max_connections: '100', log_min_duration_statement: '500ms', password_encryption: 'scram-sha-256' });
    expect(Object.keys(dev).sort()).toEqual(Object.keys(conf('postgresql.conf')).sort());
  });
});

describe('F-127 마이그레이션 줄 끝 — 체크아웃과 무관하게 LF(drizzle 기록 해시 = LF 기준)', () => {
  const dirs = ['packages/db/migrations', 'packages/db/rollback'];

  it('.gitattributes가 마이그레이션 · 되돌리기 SQL을 LF로 고정한다', () => {
    const ga = read('.gitattributes');
    expect(ga).toMatch(/^packages\/db\/migrations\/\*\* text eol=lf$/m);
    expect(ga).toMatch(/^packages\/db\/rollback\/\*\* text eol=lf$/m);
  });

  it('작업 트리의 마이그레이션 · 되돌리기 파일에 CR이 없다', () => {
    for (const d of dirs) {
      for (const f of readdirSync(new URL(d, root), { recursive: true }) as string[]) {
        if (!/\.(sql|json)$/.test(f)) continue;
        expect(read(`${d}/${f.replace(/\\/g, '/')}`).includes('\r'), `${d}/${f}`).toBe(false);
      }
    }
  });

  it('0001 파일 해시 = LF 기준 해시(7daf666f…) — Windows 체크아웃에서도', () => {
    const h = createHash('sha256').update(read('packages/db/migrations/0001_audit_partition.sql')).digest('hex');
    expect(h).toBe('7daf666f0f6bc2088e165a263ae13c9469ec95d3e025f797856c6bf6a5383027');
  });

  it('0002는 행을 지우는 문(DELETE · TRUNCATE · DROP TABLE)이 없다', () => {
    const sql = read('packages/db/migrations/0002_db_roles.sql').replace(/--.*$/gm, '');
    expect(sql).not.toMatch(/\b(DELETE\s+FROM|TRUNCATE|DROP\s+TABLE|DROP\s+SCHEMA)\b/i);
  });
});
