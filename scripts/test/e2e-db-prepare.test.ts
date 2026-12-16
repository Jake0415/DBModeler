// T-P1-11a — main 전용 관문 DB 준비(scripts/e2e-db-prepare-lib.mjs) 판정 · 실행 순서
// 안전장치: ① worktree 거부 ② DB 이름 허용 목록(neodb_gate · neodb_gate_tpl) ③ --dry-run 은 DB · Docker 를 건드리지 않음
// ④ .env 는 --write-env 일 때만 백업 뒤 두 주소의 DB 이름만 바꾼다. 실행 순서는 가짜 exec 가 받은 명령으로 확인한다(실제 Docker 없음).
// 수정 1(리뷰 TP111A-01 ~ 04): 실행 허용 판정(GIT_* 지운 환경 · 스크립트 실제 경로 = 기본 체크아웃 · main 브랜치) · 첫 DB 변경 전 접속 대상 확인
// (pg-connection-string 규칙 — pg 가 실제로 쓰는 것) · seed 출력의 임시 비밀번호 가림 · --write-env 안전 변환(parseEnv 표기 보존 + 다시 읽어 검증).
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_DBS, loadTempPwPlan, tempPwRefreshSql, GATE_DB, GATE_TEMPLATE_DB, assertAllowedDb, backupName, buildSteps, envWithDb, isWorktree, parseArgs,
  replaceDbName, rewriteEnvText, runPrepare, gitEnv, judgeCheckout, checkDbTarget, publishedPorts, redactSecrets, loadPgParse, nodeDeps,
  publishedBindings, seedTestUrlProblems,
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
} from '../e2e-db-prepare-lib.mjs';

const ENV_TEXT = [
  '# 개발 환경',
  // 앱 주소에만 쿼리 — 소유 주소(db:seed:test 대상)에 쿼리가 있으면 사전 검사가 거부한다(F-184 · TP111A-08)
  'DATABASE_URL=postgres://neodb_app:neodb-app-dev@localhost:55432/neodb?sslmode=disable',
  'DATABASE_OWNER_URL=postgres://neodb_owner:neodb-owner-dev@localhost:55432/neodb',
  'API_PORT=4310',
  '',
].join('\r\n');

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
// pg 가 실제로 주소를 푸는 함수(packages/db → pg → pg-connection-string) — 시험이 따로 찾아 둔다(lib 의 loadPgParse 와 별개)
const pgRequire = createRequire(createRequire(path.join(ROOT, 'packages', 'db', 'package.json')).resolve('pg'));
const realParse = (pgRequire('pg-connection-string') as { parse: (s: string) => Record<string, unknown> }).parse;
const SECRET = 'Tmp-Secret-9f8e7d';

// Windows 에서 path.join 이 \ 를 쓰므로 가짜 파일 경로는 / 로 맞춘다
const slash = (p: string) => p.split(String.fromCharCode(92)).join('/');
type Call = { cmd: string; args: string[]; env?: Record<string, string | undefined> };
type NpmOut = { code?: number; stdout?: string; stderr?: string };
type Over = {
  worktree?: boolean; branch?: string | null; running?: string; ports?: string | null; failOn?: (c: Call) => boolean; tplExists?: boolean;
  envText?: string | null; npmOut?: Record<string, NpmOut>; failWrite?: (p: string, opts?: { exclusive?: boolean }) => boolean;
};
function harness(over: Over = {}) {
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
      // 실제 spawn 처럼 env 를 주지 않으면 부모 환경을 물려받는다. 물려받은 GIT_DIR 은 다른 저장소(그 저장소는 main 체크아웃 · main 브랜치)를 가리킨다.
      const env = opts.env ?? deps.env;
      const other = Boolean(env.GIT_DIR);
      const wt = !other && over.worktree;
      const vals: Record<string, string> = {
        '--show-toplevel': other ? '/other' : '/repo',
        '--git-dir': other ? '/other/.git' : wt ? '/main/.git/worktrees/t1' : '/repo/.git',
        '--git-common-dir': other ? '/other/.git' : wt ? '/main/.git' : '/repo/.git',
      };
      if (args.includes('rev-parse')) return { code: 0, stdout: `${args.filter((a) => a in vals).map((a) => vals[a]).join('\n')}\n`, stderr: '' };
      if (args.includes('symbolic-ref')) {
        const ref = other || over.branch === undefined ? 'refs/heads/main' : over.branch;
        return ref ? { code: 0, stdout: `${ref}\n`, stderr: '' } : { code: 1, stdout: '', stderr: '' };
      }
      return { code: 129, stdout: '', stderr: 'unknown git call' };
    }
    if (cmd === 'docker' && args[0] === 'inspect') return { code: 0, stdout: `${over.running ?? 'true'}\n`, stderr: '' };
    if (cmd === 'docker' && args[0] === 'port') return over.ports === null ? { code: 1, stdout: '', stderr: 'no public port' } : { code: 0, stdout: over.ports ?? '0.0.0.0:55432\n[::]:55432\n', stderr: '' };
    if (cmd === 'npm') { const o = over.npmOut?.[args[1]]; if (o) return { code: o.code ?? 0, stdout: o.stdout ?? '', stderr: o.stderr ?? '' }; }
    if (cmd === 'docker' && args.includes('-tA') && args.join(' ').includes('pg_database')) return { code: 0, stdout: over.tplExists ? '1\n' : '', stderr: '' };
    return { code: 0, stdout: '', stderr: '' };
  };
  const deps = {
    cwd: '/repo', scriptRoot: '/repo', realpath: (p: string) => p, loadPgParse: () => realParse,
    env: {} as Record<string, string | undefined>, exec,
    readFile: (raw: string) => { const p = slash(raw); if (!(p in files)) throw Object.assign(new Error('없음'), { code: 'ENOENT' }); return files[p]; },
    writeFile: (raw: string, s: string, opts?: { exclusive?: boolean }) => {
      const p = slash(raw);
      if (over.failWrite?.(p, opts)) throw Object.assign(new Error('쓰기 실패'), { code: 'EACCES' });
      if (opts?.exclusive && p in files) throw Object.assign(new Error('이미 있음'), { code: 'EEXIST' });
      files[p] = s;
    },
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

  it('단계 순서: 컨테이너 확인 → 접속 대상 확인 → TEMPLATE 새로 → 20-database.sql → migrate → seed → seed:test → TEMPLATE 표시 → neodb_gate 복제 → 20-database.sql', () => {
    expect(buildSteps().map((s: { id: string }) => s.id)).toEqual([
      'container', 'check-targets', 'drop-template', 'create-template', 'db-sql-template', 'migrate', 'seed', 'seed-test', 'mark-template', 'drop-gate', 'create-gate', 'db-sql-gate', 'refresh-temp-gate',
    ]);
  });

  it('공용 TEMPLATE 시험 시드에 선택 시드(SEED_FIXTURES)를 넣지 않는다 — 빈 시스템 전제 · 호출자 값 보존(TP5952-03), 필요한 시험이 스스로 준비', async () => {
    const step = buildSteps().find((s: { id: string }) => s.id === 'seed-test') as { env?: Record<string, string>; title: string };
    expect(step.env).toBeUndefined();
    expect(step.title).not.toMatch(/SEED_FIXTURES|legacy/);
    const h = harness();
    expect(await runPrepare([], { ...h.deps, env: { ...h.deps.env, SEED_FIXTURES: 'admin2' } })).toBe(0);
    const seedTest = h.calls.find((c) => c.cmd === 'npm' && c.args.includes('db:seed:test'));
    expect(seedTest, 'db:seed:test 호출').toBeTruthy();
    // 호출자가 지정한 값을 덮지 않는다(legacy 로 바꾸지 않음)
    expect(seedTest!.env?.SEED_FIXTURES).toBe('admin2');
  });
});

describe('e2e:db:prepare — 실행(runPrepare)', () => {
  it('worktree 에서는 거부 — 종료 코드 2 · "main 체크아웃에서만" · Docker · npm 을 부르지 않는다', async () => {
    const h = harness({ worktree: true });
    expect(await runPrepare([], h.deps)).toBe(2);
    expect(h.err.join('\n')).toMatch(/main 체크아웃에서만/);
    expect(h.calls.every((c) => c.cmd === 'git')).toBe(true);
  });

  it('--dry-run 은 할 일만 출력 — worktree 에서도 출력하고(실제 실행은 거부된다고 알림) git 밖의 명령은 부르지 않는다', async () => {
    const h = harness({ worktree: true });
    expect(await runPrepare(['--dry-run'], h.deps)).toBe(0);
    const text = h.out.join('\n');
    expect(text).toMatch(/dry-run/);
    expect(text).toMatch(/neodb_gate_tpl/);
    expect(text).toMatch(/worktree/);
    expect(text).not.toMatch(/neodb-app-dev|neodb-owner-dev/); // 비밀번호가 든 주소를 찍지 않는다
    expect(h.calls.every((c) => c.cmd === 'git')).toBe(true);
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
      "UPDATE iam.users SET pw_temp_until = clock_timestamp() + make_interval(hours => 24) WHERE id IN ('tdatmp') AND pw_temp AND lower(mail) LIKE '%@test.localhost' RETURNING id",
    ]);
    const npm = h.calls.filter((c) => c.cmd === 'npm');
    expect(npm.map((c) => c.args.join(' '))).toEqual(['run db:migrate', 'run db:seed', 'run db:seed:test']);
    for (const c of npm) {
      expect(c.env?.DATABASE_URL).toBe('postgres://neodb_app:neodb-app-dev@localhost:55432/neodb_gate_tpl?sslmode=disable');
      expect(c.env?.DATABASE_OWNER_URL).toBe('postgres://neodb_owner:neodb-owner-dev@localhost:55432/neodb_gate_tpl');
    }
    // 20-database.sql 은 슈퍼유저 psql -f 로 TEMPLATE · neodb_gate 에(DB 단위 권한은 TEMPLATE 복제로 따라오지 않는다)
    const files = h.calls.filter((c) => c.cmd === 'docker' && c.args.includes('psql') && c.args.includes('-f'));
    expect(files.map((c) => c.args[c.args.indexOf('-d') + 1])).toEqual(['neodb_gate_tpl', 'neodb_gate']);
    const psqlCalls = h.calls.filter((x) => x.cmd === 'docker' && x.args.includes('psql'));
    expect(psqlCalls.length).toBe(10); // 있는지 조회 · 표시 풀기 · 지우기 · 만들기 · -f · 표시 · 지우기 · 복제 · -f · 임시 비밀번호 기한
    const refresh = psqlCalls[psqlCalls.length - 1]!;
    expect(refresh.args[refresh.args.indexOf('-d') + 1]).toBe('neodb_gate'); // 복제한 관문 DB 에만 — TEMPLATE 은 그대로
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
    h.deps.env = { DATABASE_URL: 'postgres://neodb_app:envpw@127.0.0.1:55432/neodb', DATABASE_OWNER_URL: 'postgres://neodb_owner:envpw@127.0.0.1:55432/neodb' };
    expect(await runPrepare([], h.deps)).toBe(0);
    expect(h.calls.find((c) => c.cmd === 'npm')?.env?.DATABASE_OWNER_URL).toBe('postgres://neodb_owner:envpw@127.0.0.1:55432/neodb_gate_tpl');
  });

  it('개발 컨테이너가 떠 있지 않으면 아무것도 만들지 않고 멈춘다(종료 1)', async () => {
    const h = harness({ running: 'false' });
    expect(await runPrepare([], h.deps)).toBe(1);
    expect(h.err.join('\n')).toMatch(/neodb-dev-postgres/);
    expect(sqlOf(h.calls)).toEqual([]);
  });

  it('중간 단계가 실패하면 거기서 멈추고 그 종료 코드로 끝난다 — 뒤 단계(TEMPLATE 표시 · 복제)는 돌지 않는다', async () => {
    const h = harness({ failOn: (c) => c.cmd === 'npm' && c.args.includes('db:seed') });
    expect(await runPrepare([], h.deps)).toBe(3); // npm 단계 실패는 그 종료 코드를 그대로(TP111A-03)
    expect(h.err.join('\n')).toMatch(/seed/);
    expect(sqlOf(h.calls).some((s: string) => s.includes('IS_TEMPLATE true'))).toBe(false);
  });

  it('.env 에 주소가 없으면 멈춘다(main 의 .env 를 먼저 맞추라고)', async () => {
    const h = harness({ envText: null });
    expect(await runPrepare([], h.deps)).toBe(1);
    expect(h.err.join('\n')).toMatch(/DATABASE_URL/);
  });
});

const APP = 'postgres://neodb_app:neodb-app-dev@localhost:55432/neodb';
const OWN = 'postgres://neodb_owner:neodb-owner-dev@localhost:55432/neodb';
const allText = (h: { out: string[]; err: string[] }) => [...h.out, ...h.err].join('\n');
const dbChanges = (calls: Call[]) => calls.filter((c) => c.cmd === 'docker' && (c.args.includes('psql') || c.args[0] === 'cp'));

describe('TP111A-01 실행 허용 판정 — GIT_* 지운 환경 · 스크립트 실제 경로 = 기본 체크아웃 · main 브랜치', () => {
  it('git 을 부를 환경은 상속된 GIT_* 를 모두 지운다(대소문자 무관) — 다른 값은 그대로', () => {
    const e = gitEnv({ GIT_DIR: '/x/.git', GIT_WORK_TREE: '/x', GIT_COMMON_DIR: '/x/.git', git_index_file: 'i', GIT_CONFIG_PARAMETERS: "'core.worktree=/x'", PATH: 'p', DATABASE_URL: 'u' });
    expect(e).toEqual({ PATH: 'p', DATABASE_URL: 'u' });
  });

  it('[GIT_DIR] 상속된 GIT_DIR 이 다른 저장소(main)를 가리켜도 worktree 판정을 우회하지 못한다 — 종료 2 · DB 변경 없음', async () => {
    const h = harness({ worktree: true });
    h.deps.env = { GIT_DIR: '/other/.git', GIT_WORK_TREE: '/other' };
    expect(await runPrepare([], h.deps)).toBe(2);
    expect(h.err.join('\n')).toMatch(/worktree/);
    expect(h.calls.every((c) => c.cmd === 'git')).toBe(true);
    for (const c of h.calls) expect(Object.keys(c.env ?? { missing: 1 }).some((k) => /^GIT_/i.test(k))).toBe(false);
  });

  it('[다른 브랜치] main 체크아웃이라도 브랜치가 main 이 아니면 거부 — 종료 2 · 이유 한 줄 · DB 변경 없음', async () => {
    const h = harness({ branch: 'refs/heads/feature/x' });
    expect(await runPrepare([], h.deps)).toBe(2);
    expect(h.err).toHaveLength(1);
    expect(h.err[0]).toMatch(/main 브랜치/);
    expect(h.err[0]).toMatch(/feature\/x/);
    expect(h.calls.every((c) => c.cmd === 'git')).toBe(true);
  });

  it('HEAD 가 분리되어 있으면(브랜치 없음) 거부', async () => {
    const h = harness({ branch: null });
    expect(await runPrepare([], h.deps)).toBe(2);
    expect(h.err[0]).toMatch(/분리/);
  });

  it('[worktree] worktree 는 거부 — 판정 결과에 worktree 를 적는다', async () => {
    const h = harness({ worktree: true });
    expect(await runPrepare([], h.deps)).toBe(2);
    expect(h.err[0]).toMatch(/worktree/);
  });

  it('스크립트 실제 경로가 체크아웃 최상위가 아니면(다른 저장소 안에 복사 · 링크된 스크립트) 거부', async () => {
    const h = harness();
    h.deps.scriptRoot = '/elsewhere';
    expect(await runPrepare([], h.deps)).toBe(2);
    expect(h.err[0]).toMatch(/최상위/);
    // git 은 스크립트 위치에서 부른다(-C <스크립트 체크아웃>) — 실행한 폴더(process.cwd)가 아니라
    expect(h.calls[0].args.slice(0, 2)).toEqual(['-C', '/elsewhere']);
  });

  it('judgeCheckout: 실제 경로(realpath)로 비교 — 링크로 들어온 경로도 같은 체크아웃이면 허용', () => {
    const h = harness();
    const real = (p: string) => p.replace('/link', '/repo');
    const r = judgeCheckout({ exec: h.deps.exec, env: {}, scriptRoot: '/link', realpath: real });
    expect(r).toMatchObject({ ok: true, reasons: [] });
  });

  it('--dry-run 은 어디서나 출력하되, 거부될 때 판정 결과(이유)를 적는다 — 허용이면 허용이라고', async () => {
    const wt = harness({ worktree: true });
    expect(await runPrepare(['--dry-run'], wt.deps)).toBe(0);
    expect(wt.out.join('\n')).toMatch(/실제 실행은 거부된다 — .*worktree/);
    const br = harness({ branch: 'refs/heads/dev' });
    expect(await runPrepare(['--dry-run'], br.deps)).toBe(0);
    expect(br.out.join('\n')).toMatch(/실제 실행은 거부된다 — .*main 브랜치.*dev/);
    const ok = harness();
    expect(await runPrepare(['--dry-run'], ok.deps)).toBe(0);
    expect(ok.out.join('\n')).toMatch(/실행 판정: 허용/);
    expect(ok.out.join('\n')).not.toMatch(/거부/);
    const gitFail = harness({ failOn: (c) => c.cmd === 'git' });
    expect(await runPrepare(['--dry-run'], gitFail.deps)).toBe(0);
    expect(gitFail.out.join('\n')).toMatch(/실제 실행은 거부된다 — git 판정 실패/);
  });
});

describe('TP111A-02 첫 DB 변경 전 접속 대상 확인 — 호스트 · 포트(게시 포트) · 사용자 · DB 이름', () => {
  const ports = ['55432'];
  const ok = { key: 'DATABASE_URL', user: 'neodb_app', db: 'neodb_gate_tpl', ports, parse: realParse };

  it('checkDbTarget: 맞으면 이유 없음 — localhost · 127.0.0.1 · ::1([::1]) 허용', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]', 'LOCALHOST']) {
      expect(checkDbTarget(`postgres://neodb_app:pw@${host}:55432/neodb_gate_tpl`, ok)).toEqual([]);
    }
  });

  it('[쿼리 host 덮어쓰기] 주소 칸은 localhost 라도 ?host= 가 다른 호스트면 거부(pg-connection-string 규칙)', () => {
    const r = checkDbTarget('postgres://neodb_app:pw@localhost:55432/neodb_gate_tpl?host=db.example.com', ok);
    expect(r.join(' ')).toMatch(/호스트 db\.example\.com/);
    expect(checkDbTarget('postgres://neodb_app:pw@localhost:55432/neodb_gate_tpl?host=%2Ftmp', ok).join(' ')).toMatch(/호스트/);
    expect(checkDbTarget('postgres://neodb_app:pw@/neodb_gate_tpl', ok).join(' ')).toMatch(/호스트 \(없음\)/);
  });

  it('[포트 다름] 게시 포트와 다르거나(?port= 덮어쓰기 포함) 비어 있으면 거부', () => {
    expect(checkDbTarget('postgres://neodb_app:pw@localhost:5432/neodb_gate_tpl', ok).join(' ')).toMatch(/포트 5432/);
    expect(checkDbTarget('postgres://neodb_app:pw@localhost:55432/neodb_gate_tpl?port=5433', ok).join(' ')).toMatch(/포트 5433/);
    expect(checkDbTarget('postgres://neodb_app:pw@localhost/neodb_gate_tpl', ok).join(' ')).toMatch(/포트 \(없음\)/);
  });

  it('[사용자 바뀜] 앱 주소는 neodb_app, 소유 주소는 neodb_owner — ?user= 덮어쓰기도 잡는다', () => {
    expect(checkDbTarget('postgres://neodb_owner:pw@localhost:55432/neodb_gate_tpl', ok).join(' ')).toMatch(/사용자 neodb_owner.*neodb_app/);
    expect(checkDbTarget('postgres://neodb_app:pw@localhost:55432/neodb_gate_tpl?user=neodb', ok).join(' ')).toMatch(/사용자 neodb/);
  });

  it('[DB 이름 다름] DB 이름이 단계의 관문 DB 가 아니면 거부 · 비밀번호는 이유에 나오지 않는다', () => {
    const r = checkDbTarget('postgres://neodb_app:S3cr3t-pw@localhost:55432/neodb', ok);
    expect(r.join(' ')).toMatch(/DB neodb\b.*neodb_gate_tpl/);
    expect(checkDbTarget('postgres://neodb_app:S3cr3t-pw@db.example.com:5432/neodb?user=x', ok).join(' ')).not.toMatch(/S3cr3t/);
    // postgres:// 가 아닌 글(예: 'pw@host/db')은 풀지 않는다 — 원문 · 원문 조각을 이유에 넣지 않는다
    expect(checkDbTarget('S3cr3t@localhost/db', ok)).toEqual(['DATABASE_URL: postgres:// 주소가 아니다']);
    // 이름 꼴이 아닌 값(공백 · 따옴표 등)은 이유에 그대로 넣지 않는다
    expect(checkDbTarget("postgres://neodb_app:pw@localhost:55432/a%20S3cr3t'x", ok).join(' ')).toMatch(/DB \(표시하지 않음\)/);
  });

  it('publishedPorts: docker port 출력에서 포트만 모은다(IPv4 · IPv6 같은 포트는 하나로)', () => {
    expect(publishedPorts('0.0.0.0:55432\n[::]:55432\n')).toEqual(['55432']);
    expect(publishedPorts('')).toEqual([]);
  });

  const cases: [string, Record<string, string>, RegExp][] = [
    ['쿼리 host 덮어쓰기', { DATABASE_URL: `${APP}?host=db.example.com`, DATABASE_OWNER_URL: OWN }, /DATABASE_URL.*호스트 db\.example\.com/],
    ['포트 다름', { DATABASE_URL: APP.replace('55432', '5432'), DATABASE_OWNER_URL: OWN.replace('55432', '5432') }, /포트 5432/],
    ['사용자 바뀜', { DATABASE_URL: OWN, DATABASE_OWNER_URL: APP }, /DATABASE_URL.*사용자 neodb_owner/],
  ];
  for (const [name, env, msg] of cases) {
    it(`[${name}] runPrepare 는 어떤 docker exec SQL 보다도 먼저 거부 — 종료 2 · 비밀번호 출력 없음`, async () => {
      const h = harness();
      h.deps.env = env;
      expect(await runPrepare([], h.deps)).toBe(2);
      expect(h.err.join('\n')).toMatch(msg);
      expect(dbChanges(h.calls)).toEqual([]);
      expect(h.calls.filter((c) => c.cmd === 'npm')).toEqual([]);
      expect(allText(h)).not.toMatch(/neodb-app-dev|neodb-owner-dev/);
    });
  }

  it('[포트 다름] 컨테이너 게시 포트가 주소와 다르면 거부 · 게시 포트를 알 수 없어도 거부(DB 변경 없음)', async () => {
    const h = harness({ ports: '0.0.0.0:55433\n' });
    expect(await runPrepare([], h.deps)).toBe(2);
    expect(h.err.join('\n')).toMatch(/포트 55432.*55433/);
    expect(dbChanges(h.calls)).toEqual([]);
    const n = harness({ ports: null });
    expect(await runPrepare([], n.deps)).toBe(2);
    expect(n.err.join('\n')).toMatch(/게시 포트/);
    expect(dbChanges(n.calls)).toEqual([]);
  });

  it('pg-connection-string 을 찾지 못하면 확인할 수 없으므로 거부(종료 2 · DB 변경 없음)', async () => {
    const h = harness();
    h.deps.loadPgParse = () => { throw new Error('Cannot find module'); };
    expect(await runPrepare([], h.deps)).toBe(2);
    expect(h.err.join('\n')).toMatch(/pg-connection-string/);
    expect(dbChanges(h.calls)).toEqual([]);
  });

  it('맞는 주소면 확인 결과(비밀번호 없이)를 찍고 이어서 실행한다 — 확인은 첫 SQL 보다 앞', async () => {
    const h = harness();
    expect(await runPrepare([], h.deps)).toBe(0);
    const portAt = h.calls.findIndex((c) => c.cmd === 'docker' && c.args[0] === 'port');
    const firstSql = h.calls.findIndex((c) => c.cmd === 'docker' && c.args.includes('psql'));
    expect(portAt).toBeGreaterThan(-1);
    expect(portAt).toBeLessThan(firstSql);
    expect(h.out.join('\n')).toMatch(/접속 대상 확인.*55432/);
    expect(allText(h)).not.toMatch(/neodb-app-dev|neodb-owner-dev/);
  });
});

describe('TP111A-03 seed 출력의 최초 관리자 임시 비밀번호 가림', () => {
  const seedOut = `대상 DB: neodb_gate_tpl (localhost:55432, DATABASE_OWNER_URL · 사용자 neodb_owner)\n최초 관리자 admin를 만들었습니다. 임시 비밀번호(24시간, 한 번만 표시): ${SECRET}\n`;

  it('redactSecrets: 비밀번호 줄 · 주소의 비밀번호 · PGPASSWORD · PASSWORD \'…\' 를 가리고 다른 줄은 그대로', () => {
    const r = redactSecrets(seedOut);
    expect(r).not.toContain(SECRET);
    expect(r).toContain('최초 관리자 admin를 만들었습니다. 임시 비밀번호(24시간, 한 번만 표시): [가림]');
    expect(r).toContain('대상 DB: neodb_gate_tpl (localhost:55432, DATABASE_OWNER_URL · 사용자 neodb_owner)');
    expect(redactSecrets('connect postgres://neodb_owner:p%40ss@localhost:55432/x failed')).toBe('connect postgres://neodb_owner:[가림]@localhost:55432/x failed');
    expect(redactSecrets('PGPASSWORD=abc123 psql')).toBe('PGPASSWORD=[가림]');
    expect(redactSecrets("ALTER ROLE neodb_app PASSWORD 'xyz'")).toBe("ALTER ROLE neodb_app PASSWORD '[가림]'");
    const cause = 'error: password authentication failed for user "neodb_owner"';
    expect(redactSecrets(cause)).toBe(cause);
    expect(redactSecrets('a\r\nb: 비밀번호: q\r\n')).toBe('a\r\nb: 비밀번호: [가림]\r\n');
  });

  it('db:seed · db:seed:test 표준 출력은 가린 뒤 보인다 — 화면 · 로그에 임시 비밀번호 값이 없다', async () => {
    const h = harness({ npmOut: { 'db:seed': { stdout: seedOut }, 'db:seed:test': { stdout: `시험 계정 2개를 만들었습니다: a, b (비밀번호: ${SECRET}-t)\n` } } });
    expect(await runPrepare([], h.deps)).toBe(0);
    const text = allText(h);
    expect(text).toContain('최초 관리자 admin를 만들었습니다'); // 출력은 lib 을 거쳐 보인다(가린 채로)
    expect(text).toContain('시험 계정 2개를 만들었습니다');
    expect(text).not.toContain(SECRET);
  });

  it('seed 가 실패하면 원인 줄(비밀번호 가림)과 그 종료 코드를 그대로 전달한다', async () => {
    const h = harness({ npmOut: { 'db:seed': { code: 4, stdout: seedOut, stderr: `error: password authentication failed for user "neodb_owner"\nPGPASSWORD=${SECRET}\n` } } });
    expect(await runPrepare([], h.deps)).toBe(4);
    const err = h.err.join('\n');
    expect(err).toContain('password authentication failed for user "neodb_owner"');
    expect(err).toMatch(/실패: npm run db:seed .*종료 코드 4/);
    expect(allText(h)).not.toContain(SECRET);
    expect(sqlOf(h.calls).some((s: string) => s.includes('IS_TEMPLATE true'))).toBe(false);
  });

  it('npm 단계 종료 코드 2 는 거부 전용이라 1 로 바꿔 전달(2 = 아무것도 바꾸지 않은 거부)', async () => {
    const h = harness({ npmOut: { 'db:migrate': { code: 2, stderr: 'boom' } } });
    expect(await runPrepare([], h.deps)).toBe(1);
    expect(h.err.join('\n')).toMatch(/종료 코드 2/);
  });
});

describe('TP111A-04 --write-env 안전 변환 — parseEnv 표기 보존 · 다시 읽어 검증 · 백업 뒤 쓰기', () => {
  const tail = 'API_PORT = 4310 # 포트\nTEST_PASSWORD="a b#c" # 시험\n';
  const forms: [string, string, string][] = [
    ['큰따옴표', `DATABASE_URL="${APP}"\nDATABASE_OWNER_URL="${OWN}"\n`, `DATABASE_URL="${APP}_gate"\nDATABASE_OWNER_URL="${OWN}_gate"\n`],
    ['작은따옴표', `DATABASE_URL='${APP}'\nDATABASE_OWNER_URL='${OWN}'\n`, `DATABASE_URL='${APP}_gate'\nDATABASE_OWNER_URL='${OWN}_gate'\n`],
    ['백틱', `DATABASE_URL=\`${APP}\`\nDATABASE_OWNER_URL=\`${OWN}\`\n`, `DATABASE_URL=\`${APP}_gate\`\nDATABASE_OWNER_URL=\`${OWN}_gate\`\n`],
    ['= 주변 공백', `DATABASE_URL = ${APP}\nDATABASE_OWNER_URL  =  "${OWN}"\n`, `DATABASE_URL = ${APP}_gate\nDATABASE_OWNER_URL  =  "${OWN}_gate"\n`],
    ['인라인 주석', `DATABASE_URL=${APP} # 앱 계정 ${APP}\nDATABASE_OWNER_URL="${OWN}" # 소유\n`, `DATABASE_URL=${APP}_gate # 앱 계정 ${APP}\nDATABASE_OWNER_URL="${OWN}_gate" # 소유\n`],
    ['CRLF', `DATABASE_URL=${APP}\r\nDATABASE_OWNER_URL="${OWN}?sslmode=disable"\r\n`, `DATABASE_URL=${APP}_gate\r\nDATABASE_OWNER_URL="${OWN}_gate?sslmode=disable"\r\n`],
    ['export 앞붙임', `export DATABASE_URL=${APP}\n  export DATABASE_OWNER_URL=${OWN}\n`, `export DATABASE_URL=${APP}_gate\n  export DATABASE_OWNER_URL=${OWN}_gate\n`],
    ['같은 키 두 번(뒤가 이김) · 주석 줄', `# DATABASE_URL=${APP}\nDATABASE_URL=postgres://x:y@localhost:55432/old\nDATABASE_URL=${APP}\nDATABASE_OWNER_URL=${OWN}\n`, `# DATABASE_URL=${APP}\nDATABASE_URL=postgres://x:y@localhost:55432/old\nDATABASE_URL=${APP}_gate\nDATABASE_OWNER_URL=${OWN}_gate\n`],
  ];
  for (const [name, head, want] of forms) {
    it(`[${name}] 표기를 보존하며 두 주소의 DB 이름만 바꾸고, parseEnv 로 다시 읽으면 다른 키는 같다`, () => {
      const r = rewriteEnvText(head + tail, GATE_DB);
      expect(r.text).toBe(want + tail);
      const before = parseEnv(head + tail);
      const after = parseEnv(r.text);
      expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
      expect(after.DATABASE_URL).toBe(replaceDbName(before.DATABASE_URL, GATE_DB));
      expect(after.DATABASE_OWNER_URL).toBe(replaceDbName(before.DATABASE_OWNER_URL, GATE_DB));
      expect(after.API_PORT).toBe('4310');
      expect(after.TEST_PASSWORD).toBe('a b#c');
    });
  }

  it('글자 그대로 찾을 수 없는 표기(큰따옴표 안 이스케이프)는 바꾸지 않고 거부 — 오류에 비밀번호 없음', () => {
    const bs = String.fromCharCode(92);
    const text = `DATABASE_URL="postgres://neodb_app:a${bs}nb@localhost:55432/neodb"\nDATABASE_OWNER_URL=${OWN}\n`;
    expect(() => rewriteEnvText(text, GATE_DB)).toThrow(/안전하게/);
    try { rewriteEnvText(text, GATE_DB); } catch (e) { expect(String((e as Error).message)).not.toMatch(/neodb-owner-dev|a.nb/); }
  });

  it('runPrepare --write-env: 변환이 안전하지 않으면 첫 DB 변경 전에 거부(종료 2) — .env 그대로', async () => {
    const bs = String.fromCharCode(92);
    const text = `DATABASE_URL="postgres://neodb_app:a${bs}nb@localhost:55432/neodb"\nDATABASE_OWNER_URL=${OWN}\n`;
    const h = harness({ envText: text });
    expect(await runPrepare(['--write-env'], h.deps)).toBe(2);
    expect(h.err.join('\n')).toMatch(/--write-env/);
    expect(h.calls.filter((c) => c.cmd !== 'git')).toEqual([]);
    expect(h.files['/repo/.env']).toBe(text);
  });

  it('runPrepare --write-env: 바뀐 .env 주소도 첫 DB 변경 전에 접속 대상 확인(프로세스 환경이 달라도 .env 쪽을 따로 본다)', async () => {
    const h = harness({ envText: `DATABASE_URL=${APP}?host=db.example.com\nDATABASE_OWNER_URL=${OWN}\n` });
    h.deps.env = { DATABASE_URL: APP, DATABASE_OWNER_URL: OWN };
    expect(await runPrepare(['--write-env'], h.deps)).toBe(2);
    expect(h.err.join('\n')).toMatch(/\.env.*호스트 db\.example\.com/);
    expect(dbChanges(h.calls)).toEqual([]);
  });

  it('runPrepare --write-env: 백업 쓰기가 실패하면 .env 를 바꾸지 않는다(종료 1) · 백업은 새 파일로만(덮어쓰지 않음)', async () => {
    const h = harness({ failWrite: (p) => p.includes('.env.gate-backup-') });
    expect(await runPrepare(['--write-env'], h.deps)).toBe(1);
    expect(h.files['/repo/.env']).toBe(ENV_TEXT);
    expect(h.err.join('\n')).toMatch(/\.env 를 바꾸지 않았다/);
    const dup = harness();
    dup.files['/repo/.env.gate-backup-20261203-140509'] = 'old';
    expect(await runPrepare(['--write-env'], dup.deps)).toBe(1);
    expect(dup.files['/repo/.env.gate-backup-20261203-140509']).toBe('old');
    expect(dup.files['/repo/.env']).toBe(ENV_TEXT);
  });

  it('runPrepare --write-env: 실행 중에 .env 가 바뀌었으면 쓰지 않는다', async () => {
    const h = harness();
    const exec0 = h.deps.exec;
    h.deps.exec = (cmd: string, args: string[], opts?: { env?: Record<string, string | undefined> }) => {
      if (cmd === 'npm' && args[1] === 'db:seed:test') h.files['/repo/.env'] = `${ENV_TEXT}X=1\n`;
      return exec0(cmd, args, opts);
    };
    expect(await runPrepare(['--write-env'], h.deps)).toBe(1);
    expect(h.files['/repo/.env']).toBe(`${ENV_TEXT}X=1\n`);
  });
});

describe('실제 Node 연결(nodeDeps · loadPgParse)', () => {
  it('loadPgParse: packages/db 의 pg 가 쓰는 pg-connection-string 을 찾는다(쿼리 host 우선)', () => {
    const parse = loadPgParse(ROOT);
    expect(parse).toBe(realParse); // pg 가 쓰는 바로 그 모듈
    expect(parse('postgres://u:p@localhost:1/d?host=h2')).toMatchObject({ host: 'h2', port: '1', user: 'u', database: 'd' });
  });

  it('nodeDeps: 스크립트 실제 경로 · 명령 출력은 받아서 돌려준다(터미널로 바로 내보내지 않음) · 백업은 새 파일로만', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'neodb-gate-deps-'));
    try {
      const d = nodeDeps(dir);
      expect(d.scriptRoot).toBe(d.realpath(dir));
      expect(d.cwd).toBe(d.scriptRoot);
      expect(d.sqlFile).toBe(path.join(d.scriptRoot, 'infra', 'postgres', 'initdb', '20-database.sql'));
      expect(d.realpath(path.join(dir, 'none'))).toBe(path.join(dir, 'none'));
      const r = d.exec(process.execPath, ['-e', `console.log('임시 비밀번호: ' + process.env.X); console.error('e'); process.exit(5)`], { env: { ...process.env, X: SECRET } });
      expect(r).toMatchObject({ code: 5, stdout: `임시 비밀번호: ${SECRET}\n`, stderr: 'e\n' });
      expect(d.exec('neodb-no-such-command-xyz', [], {}).code).not.toBe(0);
      const f = path.join(dir, 'a.txt');
      d.writeFile(f, '1');
      expect(d.readFile(f)).toBe('1');
      expect(() => d.writeFile(f, '2', { exclusive: true })).toThrow();
      expect(d.readFile(f)).toBe('1');
      writeFileSync(f, '3');
      expect(typeof d.now().getTime()).toBe('number');
      expect(typeof d.loadPgParse).toBe('function');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('F-184 (TP111A-07 ~ 10) — 게시 주소+포트 · db:seed:test 사전 검사 · 여러 줄 · 색 코드 가림 · 교체 직전 .env 재확인', () => {
  const ok = { key: 'DATABASE_URL', user: 'neodb_app', db: 'neodb_gate_tpl', parse: realParse };
  const url = (host: string) => `postgres://neodb_app:pw@${host}:55432/neodb_gate_tpl`;

  it('publishedBindings: docker port 출력의 게시 주소와 포트를 함께 모은다(IPv6 괄호 풀기 · 같은 것은 하나로)', () => {
    expect(publishedBindings('0.0.0.0:55432\n[::]:55432\n0.0.0.0:55432\n')).toEqual([{ host: '0.0.0.0', port: '55432' }, { host: '::', port: '55432' }]);
    expect(publishedBindings('127.0.0.1:55432\r\n')).toEqual([{ host: '127.0.0.1', port: '55432' }]);
    expect(publishedBindings('')).toEqual([]);
  });

  it.each([
    ['0.0.0.0 · :: 게시 — localhost · 127.0.0.1 · ::1 모두 맞음', '0.0.0.0:55432\n[::]:55432', ['localhost', '127.0.0.1', '[::1]'], []],
    ['127.0.0.1 만 게시 — localhost · 127.0.0.1 맞음, ::1 은 그 주소로 게시되지 않음', '127.0.0.1:55432', ['localhost', '127.0.0.1'], ['[::1]']],
    ['다른 주소(192.168.0.5)에만 게시 — 루프백 주소는 이 컨테이너가 아닐 수 있다', '192.168.0.5:55432', [], ['localhost', '127.0.0.1', '[::1]']],
    ['포트는 같아도 주소가 다른 포트 게시와 섞이지 않는다', '127.0.0.1:55433\n0.0.0.0:55432', ['127.0.0.1', 'localhost'], ['[::1]']],
  ])('checkDbTarget(주소+포트): %s', (_t, out, good, bad) => {
    const bindings = publishedBindings(out);
    for (const h of good) expect(checkDbTarget(url(h), { ...ok, bindings })).toEqual([]);
    for (const h of bad) expect(checkDbTarget(url(h), { ...ok, bindings }).join(' ')).toMatch(/게시/);
  });

  it('runPrepare: 다른 주소에만 게시된 컨테이너면 첫 DB 변경 전에 거부(종료 2)', async () => {
    const h = harness({ ports: '192.168.0.5:55432\n' });
    expect(await runPrepare([], h.deps)).toBe(2);
    expect(h.err.join('\n')).toMatch(/게시/);
    expect(h.calls.filter((c) => c.cmd === 'docker' && c.args.includes('psql'))).toEqual([]);
  });

  it.each([
    ['맞음', 'postgres://neodb_owner:pw@localhost:55432/neodb_gate_tpl', null],
    ['쿼리 매개변수', 'postgres://neodb_owner:pw@localhost:55432/neodb_gate_tpl?sslmode=disable', /쿼리/],
    ['포트 55432 아님', 'postgres://neodb_owner:pw@localhost:55433/neodb_gate_tpl', /55432/],
    ['루프백 아님', 'postgres://neodb_owner:pw@db.example.com:55432/neodb_gate_tpl', /localhost/],
    ['neodb · neodb_* 아님', 'postgres://neodb_owner:pw@localhost:55432/other', /neodb/],
    ['주소 아님', 'nope', /읽지 못/],
  ])('seedTestUrlProblems(db:seed:test 의 assertDevDatabase 와 같은 조건): %s', (_t, u, re) => {
    const p = seedTestUrlProblems(u);
    if (re) expect(p.join(' ')).toMatch(re); else expect(p).toEqual([]);
    expect(p.join(' ')).not.toMatch(/pw@/);
  });

  it('runPrepare: 소유 주소가 db:seed:test 조건에 맞지 않으면 마이그레이션 전에 거부(종료 2 · DB 변경 · npm 없음)', async () => {
    const h = harness({ envText: ENV_TEXT.replace('55432/neodb\r\n', '55432/neodb?sslmode=disable\r\n') });
    expect(await runPrepare([], h.deps)).toBe(2);
    expect(h.err.join('\n')).toMatch(/db:seed:test/);
    expect(h.calls.filter((c) => c.cmd === 'npm' || (c.cmd === 'docker' && c.args.includes('psql')))).toEqual([]);
  });

  it.each([
    ['값이 다음 줄', `임시 비밀번호(24시간, 한 번만 표시):\n${SECRET}\n다음 줄`],
    ['낱말로 끝나고 값이 다음 줄', `임시 비밀번호\n  ${SECRET}\n`],
    ['색 코드로 끊김', `임시 \u001b[33m비밀번호\u001b[0m: \u001b[1m${SECRET}\u001b[22m\n`],
    ['색 코드 + 다음 줄', `\u001b[32mpassword=\u001b[0m\r\n\u001b[1m${SECRET}\u001b[0m\r\n`],
    ['다른 제어 문자(OSC · 백스페이스)가 섞인 줄', `\u001b]0;x\u0007비밀번호: a\u0008${SECRET}\n`],
  ])('redactSecrets: %s — 값이 남지 않는다', (_t, text) => {
    const r = redactSecrets(text);
    expect(r).not.toContain(SECRET);
    expect(r.includes(String.fromCharCode(27))).toBe(false);
  });

  it.each([
    ['낱말 줄 다음에 제어 문자 줄이 끼고 그 다음 줄이 값', `임시 비밀번호:\n\u0007진행\n${SECRET}\n`],
    ['제어 문자 줄이 낱말을 품고(판별 불가) 다음 줄이 값', `\u0008password=\n${SECRET}\n`],
    ['제어 문자 줄 뒤 같은 블록의 여러 줄', `\u0007x\n관리자\n${SECRET}\n`],
  ])('[TP111C-06] redactSecrets: %s — 가림 상태를 잇고 판별 못 한 블록은 빈 줄까지 생략', (_t, text) => {
    const r = redactSecrets(text);
    expect(r).not.toContain(SECRET);
    expect(r).toContain('[가림');
  });

  it('[TP111C-06] redactSecrets: 제어 문자 블록은 빈 줄에서 끝나고, 그 뒤 첫 줄은 가린 다음 나머지는 그대로', () => {
    expect(redactSecrets('\u0007x\n관리자\n\n뒤 첫 줄\n대상 DB: neodb_gate\n'))
      .toBe('[가림 — 제어 문자가 섞인 줄 생략]\n[가림 — 제어 문자 줄과 같은 블록이라 생략]\n\n[가림]\n대상 DB: neodb_gate\n');
  });

  it('redactSecrets: 비밀번호와 상관없는 줄은 색 코드만 지우고 그대로 · 값이 같은 줄에 있으면 다음 줄은 그대로', () => {
    expect(redactSecrets('\u001b[32m마이그레이션을 적용했습니다\u001b[0m\n')).toBe('마이그레이션을 적용했습니다\n');
    expect(redactSecrets(`비밀번호: ${SECRET}\n대상 DB: neodb_gate_tpl\n`)).toBe('비밀번호: [가림]\n대상 DB: neodb_gate_tpl\n');
  });

  it('runPrepare --write-env: 백업을 쓴 뒤 교체 직전에 .env 가 바뀌었으면 쓰지 않는다(종료 1 · 백업은 남김)', async () => {
    const h = harness();
    const write0 = h.deps.writeFile;
    h.deps.writeFile = (p: string, s: string, opts?: { exclusive?: boolean }) => {
      write0(p, s, opts);
      if (slash(p).includes('.env.gate-backup-')) h.files['/repo/.env'] = `${ENV_TEXT}EDITED=1\n`;
    };
    expect(await runPrepare(['--write-env'], h.deps)).toBe(1);
    expect(h.files['/repo/.env']).toBe(`${ENV_TEXT}EDITED=1\n`);
    expect(h.files['/repo/.env.gate-backup-20261203-140509']).toBe(ENV_TEXT);
    expect(h.err.join('\n')).toMatch(/교체 직전.*바뀌었다/);
  });
});

describe('[T-P1-13s] 시험 DB 임시 비밀번호 기한 새로 고침 — SQL 과 대상 검사', () => {
  const plan = { ids: ['tdatmp'], hours: 24 };
  it('[S-09][T-P1-13s] 계획은 시험 계정 정의(pwTemp) · 기한은 TEMP_PASSWORD_HOURS(@neodb/domain 소스)', async () => {
    expect(await loadTempPwPlan()).toEqual(plan);
  });

  it('[S-09][T-P1-13s] SQL — pw_temp_until 한 열만, 정의된 계정 · 시험 메일 · 임시 비밀번호 상태만, 바뀐 ID 를 돌려받는다', () => {
    expect(tempPwRefreshSql('neodb_gate', plan)).toBe(
      "UPDATE iam.users SET pw_temp_until = clock_timestamp() + make_interval(hours => 24) WHERE id IN ('tdatmp') AND pw_temp AND lower(mail) LIKE '%@test.localhost' RETURNING id");
    expect(tempPwRefreshSql('neodb_jake_t_x_0123456789ab', { ids: ['a1', 'b2'], hours: 2 })).toContain("id IN ('a1', 'b2')");
  });

  it.each([
    ['개발 DB neodb', 'neodb'], ['빈 이름', ''], ['neodb_ 가 아닌 이름', 'postgres'], ['따옴표', 'neodb_x"y'], ['대문자', 'neodb_X'], ['TEMPLATE', 'neodb_gate_tpl'],
  ])('[S-09] 대상 거부(시험 DB 만): %s', (_t, db) => {
    expect(() => tempPwRefreshSql(db, plan)).toThrow(/시험 DB/);
  });

  it.each([
    ['ID 에 따옴표', { ids: ["t'x"], hours: 24 }], ['빈 목록', { ids: [], hours: 24 }], ['기한 0', { ids: ['tdatmp'], hours: 0 }],
    ['기한 소수', { ids: ['tdatmp'], hours: 1.5 }], ['기한 과대', { ids: ['tdatmp'], hours: 10000 }], ['기한 문자열', { ids: ['tdatmp'], hours: '24' }],
  ])('[S-09] 계획 거부: %s', (_t, p) => {
    expect(() => tempPwRefreshSql('neodb_gate', p)).toThrow(/임시 비밀번호/);
  });
});

describe('[T-P1-13s] loadTempPwPlan — 따로 띄운 node 로 읽는다(Playwright 변환기 밖)', () => {
  it('[S-09][T-P1-13s] node 실패 · 시작 실패는 이유를 담아 던진다', async () => {
    await expect(loadTempPwPlan(undefined, () => ({ status: 1, stdout: '', stderr: 'SyntaxError: x\nmore' }))).rejects.toThrow(/node 종료 코드 1 — SyntaxError: x$/);
    await expect(loadTempPwPlan(undefined, () => ({ status: null, error: new Error('ENOENT'), stdout: '', stderr: '' }))).rejects.toThrow(/node 종료 코드 - · ENOENT/);
  });
  it('[S-09][T-P1-13s] 없는 체크아웃 경로면 실패', async () => {
    await expect(loadTempPwPlan(path.join(tmpdir(), 'no-such-neodb-root'))).rejects.toThrow(/node 종료 코드/);
  });
});
