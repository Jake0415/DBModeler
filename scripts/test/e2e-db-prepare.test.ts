// T-P1-11a — main 전용 관문 DB 준비(scripts/e2e-db-prepare-lib.mjs) 판정 · 실행 순서
// 안전장치: ① worktree 거부 ② DB 이름 허용 목록(neodb_gate · neodb_gate_tpl) ③ --dry-run 은 DB · Docker 를 건드리지 않음
// ④ .env 는 --write-env 일 때만 백업 뒤 두 주소의 DB 이름만 바꾼다. 실행 순서는 가짜 exec 가 받은 명령으로 확인한다(실제 Docker 없음).
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_DBS, GATE_DB, GATE_TEMPLATE_DB, assertAllowedDb, backupName, buildSteps, envWithDb, isWorktree, parseArgs,
  replaceDbName, rewriteEnvText, runPrepare,
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
} from '../e2e-db-prepare-lib.mjs';

const ENV_TEXT = [
  '# 개발 환경',
  'DATABASE_URL=postgres://neodb_app:neodb-app-dev@localhost:55432/neodb',
  'DATABASE_OWNER_URL=postgres://neodb_owner:neodb-owner-dev@localhost:55432/neodb?sslmode=disable',
  'API_PORT=4310',
  '',
].join('\r\n');

// Windows 에서 path.join 이 \ 를 쓰므로 가짜 파일 경로는 / 로 맞춘다
const slash = (p: string) => p.split(String.fromCharCode(92)).join('/');
type Call = { cmd: string; args: string[]; env?: Record<string, string | undefined> };
function harness(over: { worktree?: boolean; running?: string; failOn?: (c: Call) => boolean; tplExists?: boolean; envText?: string | null } = {}) {
  const calls: Call[] = [];
  const out: string[] = [];
  const err: string[] = [];
  const files: Record<string, string> = {};
  if (over.envText !== null) files['/repo/.env'] = over.envText ?? ENV_TEXT;
  const exec = (cmd: string, args: string[], opts: { env?: Record<string, string | undefined> } = {}) => {
    const c = { cmd, args, env: opts.env };
    calls.push(c);
    if (over.failOn?.(c)) return { code: 3, stdout: '', stderr: '실패 사유' };
    if (cmd === 'git') {
      return over.worktree
        ? { code: 0, stdout: 'D:/project/DBModeler/.git/worktrees/t1\nD:/project/DBModeler/.git\n', stderr: '' }
        : { code: 0, stdout: 'D:/project/DBModeler/.git\nD:/project/DBModeler/.git\n', stderr: '' };
    }
    if (cmd === 'docker' && args[0] === 'inspect') return { code: 0, stdout: `${over.running ?? 'true'}\n`, stderr: '' };
    if (cmd === 'docker' && args.includes('-tA') && args.join(' ').includes('pg_database')) return { code: 0, stdout: over.tplExists ? '1\n' : '', stderr: '' };
    return { code: 0, stdout: '', stderr: '' };
  };
  const deps = {
    cwd: '/repo', env: {} as Record<string, string | undefined>, exec,
    readFile: (raw: string) => { const p = slash(raw); if (!(p in files)) throw Object.assign(new Error('없음'), { code: 'ENOENT' }); return files[p]; },
    writeFile: (p: string, s: string) => { files[slash(p)] = s; },
    log: (s: string) => out.push(s), error: (s: string) => err.push(s),
    now: () => new Date(2026, 11, 3, 14, 5, 9),
    sqlFile: '/repo/infra/postgres/initdb/20-database.sql',
  };
  return { calls, out, err, files, deps };
}
const sqlOf = (calls: Call[]) => calls.filter((c) => c.cmd === 'docker' && c.args.includes('-c')).map((c) => c.args[c.args.indexOf('-c') + 1]);

describe('e2e:db:prepare — 판정 함수', () => {
  it('git-dir 와 git-common-dir 이 다르면 worktree, 같으면 main 체크아웃(상대 경로 · 대소문자 · 구분자 정규화)', () => {
    expect(isWorktree({ gitDir: 'D:/p/.git/worktrees/a', commonDir: 'D:/p/.git', cwd: 'D:/p' })).toBe(true);
    expect(isWorktree({ gitDir: '.git', commonDir: '.git', cwd: 'D:/p' })).toBe(false);
    expect(isWorktree({ gitDir: 'D:\\P\\.git', commonDir: 'd:/p/.git/', cwd: 'D:/p', platform: 'win32' })).toBe(false);
    expect(isWorktree({ gitDir: '/p/.GIT', commonDir: '/p/.git', cwd: '/p', platform: 'linux' })).toBe(true);
  });

  it('허용 목록은 neodb_gate · TEMPLATE 하나뿐 — 개발 DB · worktree DB · 빈 이름 · 따옴표 섞인 이름은 거부', () => {
    expect(ALLOWED_DBS).toEqual(['neodb_gate', 'neodb_gate_tpl']);
    expect(GATE_DB).toBe('neodb_gate');
    expect(GATE_TEMPLATE_DB).toBe('neodb_gate_tpl');
    for (const ok of ALLOWED_DBS) expect(assertAllowedDb(ok)).toBe(ok);
    for (const bad of ['neodb', 'neodb_jake0415_t_p1_11a_c9a71da67434', '', '  ', 'neodb_gate"; DROP DATABASE neodb; --', "neodb_gate'", 'NEODB_GATE', 'neodb_gate ', undefined]) {
      expect(() => assertAllowedDb(bad)).toThrow(/허용/);
    }
  });

  it('주소의 DB 이름만 바꾼다 — 계정 · 비밀번호 · 호스트 · 포트 · 질의 문자열은 그대로', () => {
    expect(replaceDbName('postgres://neodb_app:pw@localhost:55432/neodb', GATE_DB)).toBe('postgres://neodb_app:pw@localhost:55432/neodb_gate');
    expect(replaceDbName('postgresql://u:p%40x@h:1/neodb_wt_abc?sslmode=disable#f', GATE_TEMPLATE_DB)).toBe('postgresql://u:p%40x@h:1/neodb_gate_tpl?sslmode=disable#f');
    expect(() => replaceDbName('postgres://u:p@h:1/neodb', 'neodb')).toThrow(/허용/);
    expect(() => replaceDbName('mysql://u@h/neodb', GATE_DB)).toThrow(/postgres/);
    expect(() => replaceDbName('postgres://u@h', GATE_DB)).toThrow(/postgres/);
  });

  it('.env 는 DATABASE_URL · DATABASE_OWNER_URL 줄의 DB 이름만 바꾸고 다른 줄 · 줄바꿈은 그대로', () => {
    const r = rewriteEnvText(ENV_TEXT, GATE_DB);
    expect(r.text).toBe(ENV_TEXT.replace('55432/neodb\r\n', '55432/neodb_gate\r\n').replace('55432/neodb?', '55432/neodb_gate?'));
    expect(r.changed).toEqual(['DATABASE_URL', 'DATABASE_OWNER_URL']);
    expect(() => rewriteEnvText('DATABASE_URL=postgres://u:p@h:1/neodb\n', GATE_DB)).toThrow(/DATABASE_OWNER_URL/);
    expect(() => rewriteEnvText(ENV_TEXT, 'neodb')).toThrow(/허용/);
  });

  it('TEMPLATE 환경은 두 주소의 DB 이름만 바꾼 복사본 — 원래 환경은 그대로, 주소가 없으면 멈춘다', () => {
    const base = { DATABASE_URL: 'postgres://a:b@h:1/neodb', DATABASE_OWNER_URL: 'postgres://o:p@h:1/neodb', PATH: 'x' };
    const e = envWithDb(base, GATE_TEMPLATE_DB);
    expect(e).toEqual({ DATABASE_URL: 'postgres://a:b@h:1/neodb_gate_tpl', DATABASE_OWNER_URL: 'postgres://o:p@h:1/neodb_gate_tpl', PATH: 'x' });
    expect(base.DATABASE_URL).toBe('postgres://a:b@h:1/neodb');
    expect(() => envWithDb({ DATABASE_URL: 'postgres://a:b@h:1/neodb' }, GATE_DB)).toThrow(/DATABASE_OWNER_URL/);
  });

  it('인자: --dry-run · --write-env · --help, 그 밖은 거부', () => {
    expect(parseArgs([])).toEqual({ dryRun: false, writeEnv: false, help: false });
    expect(parseArgs(['--dry-run', '--write-env'])).toEqual({ dryRun: true, writeEnv: true, help: false });
    expect(parseArgs(['-h']).help).toBe(true);
    expect(() => parseArgs(['--db=neodb'])).toThrow(/알 수 없는 인자/);
  });

  it('백업 이름은 .env.gate-backup-<시각> — .gitignore 의 .env.* 에 걸린다', () => {
    expect(backupName(new Date(2026, 11, 3, 14, 5, 9))).toBe('.env.gate-backup-20261203-140509');
  });

  it('단계 순서: 컨테이너 확인 → TEMPLATE 새로 → 20-database.sql → migrate → seed → seed:test → TEMPLATE 표시 → neodb_gate 복제 → 20-database.sql', () => {
    expect(buildSteps().map((s: { id: string }) => s.id)).toEqual([
      'container', 'drop-template', 'create-template', 'db-sql-template', 'migrate', 'seed', 'seed-test', 'mark-template', 'drop-gate', 'create-gate', 'db-sql-gate',
    ]);
  });
});

describe('e2e:db:prepare — 실행(runPrepare)', () => {
  it('worktree 에서는 거부 — 종료 코드 2 · "main 체크아웃에서만" · Docker · npm 을 부르지 않는다', async () => {
    const h = harness({ worktree: true });
    expect(await runPrepare([], h.deps)).toBe(2);
    expect(h.err.join('\n')).toMatch(/main 체크아웃에서만/);
    expect(h.calls.map((c) => c.cmd)).toEqual(['git']);
  });

  it('--dry-run 은 할 일만 출력 — worktree 에서도 출력하고(실제 실행은 거부된다고 알림) git 밖의 명령은 부르지 않는다', async () => {
    const h = harness({ worktree: true });
    expect(await runPrepare(['--dry-run'], h.deps)).toBe(0);
    const text = h.out.join('\n');
    expect(text).toMatch(/dry-run/);
    expect(text).toMatch(/neodb_gate_tpl/);
    expect(text).toMatch(/worktree/);
    expect(text).not.toMatch(/neodb-app-dev|neodb-owner-dev/); // 비밀번호가 든 주소를 찍지 않는다
    expect(h.calls.map((c) => c.cmd)).toEqual(['git']);
  });

  it('git 판정이 실패하면 멈춘다(main 으로 치지 않는다)', async () => {
    const h = harness({ failOn: (c) => c.cmd === 'git' });
    expect(await runPrepare([], h.deps)).toBe(2);
    expect(h.err.join('\n')).toMatch(/git/);
  });

  it('잘못된 인자는 종료 코드 2 · --help 는 사용법(종료 0)', async () => {
    const h = harness();
    expect(await runPrepare(['--db=neodb'], h.deps)).toBe(2);
    expect(await runPrepare(['--help'], h.deps)).toBe(0);
    expect(h.out.join('\n')).toMatch(/사용법/);
  });

  it('main: 순서대로 실행 · SQL 은 허용 목록 이름만 · migrate/seed 는 TEMPLATE 주소 환경 · .env 는 그대로 + 안내', async () => {
    const h = harness({ tplExists: true });
    expect(await runPrepare([], h.deps)).toBe(0);
    expect(sqlOf(h.calls)).toEqual([
      "SELECT 1 FROM pg_database WHERE datname = 'neodb_gate_tpl'",
      'ALTER DATABASE "neodb_gate_tpl" IS_TEMPLATE false',
      'DROP DATABASE IF EXISTS "neodb_gate_tpl" WITH (FORCE)',
      'CREATE DATABASE "neodb_gate_tpl" OWNER neodb_owner',
      'ALTER DATABASE "neodb_gate_tpl" IS_TEMPLATE true',
      'DROP DATABASE IF EXISTS "neodb_gate" WITH (FORCE)',
      'CREATE DATABASE "neodb_gate" TEMPLATE "neodb_gate_tpl" OWNER neodb_owner',
    ]);
    const npm = h.calls.filter((c) => c.cmd === 'npm');
    expect(npm.map((c) => c.args.join(' '))).toEqual(['run db:migrate', 'run db:seed', 'run db:seed:test']);
    for (const c of npm) {
      expect(c.env?.DATABASE_URL).toBe('postgres://neodb_app:neodb-app-dev@localhost:55432/neodb_gate_tpl');
      expect(c.env?.DATABASE_OWNER_URL).toBe('postgres://neodb_owner:neodb-owner-dev@localhost:55432/neodb_gate_tpl?sslmode=disable');
    }
    // 20-database.sql 은 슈퍼유저 psql -f 로 TEMPLATE · neodb_gate 에(DB 단위 권한은 TEMPLATE 복제로 따라오지 않는다)
    const files = h.calls.filter((c) => c.cmd === 'docker' && c.args.includes('psql') && c.args.includes('-f'));
    expect(files.map((c) => c.args[c.args.indexOf('-d') + 1])).toEqual(['neodb_gate_tpl', 'neodb_gate']);
    const psqlCalls = h.calls.filter((x) => x.cmd === 'docker' && x.args.includes('psql'));
    expect(psqlCalls.length).toBe(9); // 있는지 조회 · 표시 풀기 · 지우기 · 만들기 · -f · 표시 · 지우기 · 복제 · -f
    for (const c of psqlCalls) {
      expect(c.args).toContain('neodb'); // 슈퍼유저 -U neodb
      expect(c.args.join(' ')).not.toMatch(/neodb-app-dev|neodb-owner-dev|PASSWORD/); // 비밀번호를 명령 줄에 쓰지 않는다
    }
    expect(h.files['/repo/.env']).toBe(ENV_TEXT);
    const text = h.out.join('\n');
    expect(text).toMatch(/접속 DB: neodb_gate/);
    expect(text).toMatch(/\.env 의 DATABASE_URL · DATABASE_OWNER_URL 을 neodb_gate 로/);
  });

  it('TEMPLATE 이 없으면 IS_TEMPLATE false 를 건너뛴다', async () => {
    const h = harness({ tplExists: false });
    expect(await runPrepare([], h.deps)).toBe(0);
    expect(sqlOf(h.calls)).not.toContain('ALTER DATABASE "neodb_gate_tpl" IS_TEMPLATE false');
  });

  it('--write-env: .env 를 백업한 뒤 두 주소의 DB 이름만 neodb_gate 로', async () => {
    const h = harness();
    expect(await runPrepare(['--write-env'], h.deps)).toBe(0);
    expect(h.files['/repo/.env.gate-backup-20261203-140509']).toBe(ENV_TEXT);
    expect(h.files['/repo/.env']).toBe(rewriteEnvText(ENV_TEXT, GATE_DB).text);
    expect(h.out.join('\n')).toMatch(/백업/);
  });

  it('프로세스 환경의 주소가 .env 보다 우선(packages/db --env-file-if-exists 와 같은 규칙)', async () => {
    const h = harness();
    h.deps.env = { DATABASE_URL: 'postgres://a:b@h:2/neodb', DATABASE_OWNER_URL: 'postgres://o:p@h:2/neodb' };
    expect(await runPrepare([], h.deps)).toBe(0);
    expect(h.calls.find((c) => c.cmd === 'npm')?.env?.DATABASE_OWNER_URL).toBe('postgres://o:p@h:2/neodb_gate_tpl');
  });

  it('개발 컨테이너가 떠 있지 않으면 아무것도 만들지 않고 멈춘다(종료 1)', async () => {
    const h = harness({ running: 'false' });
    expect(await runPrepare([], h.deps)).toBe(1);
    expect(h.err.join('\n')).toMatch(/neodb-dev-postgres/);
    expect(sqlOf(h.calls)).toEqual([]);
  });

  it('중간 단계가 실패하면 거기서 멈추고 종료 1 — 뒤 단계(TEMPLATE 표시 · 복제)는 돌지 않는다', async () => {
    const h = harness({ failOn: (c) => c.cmd === 'npm' && c.args.includes('db:seed') });
    expect(await runPrepare([], h.deps)).toBe(1);
    expect(h.err.join('\n')).toMatch(/seed/);
    expect(sqlOf(h.calls).some((s: string) => s.includes('IS_TEMPLATE true'))).toBe(false);
  });

  it('.env 에 주소가 없으면 멈춘다(main 의 .env 를 먼저 맞추라고)', async () => {
    const h = harness({ envText: null });
    expect(await runPrepare([], h.deps)).toBe(1);
    expect(h.err.join('\n')).toMatch(/DATABASE_URL/);
  });
});
