// 시나리오 DB 초기화 잠금 · 관문 실행 막기 단위 시험(TP113-06 · TP113-08 · T-P1-13c)
// - e2e/fixtures/db-lock.ts: 잠금 키(DB 이름별 고정) · 관리 DB 주소 — 실제 Postgres 잠금 동작은 e2e/fixtures/db-lock.spec.ts(E2E — DB가 있는 실행)
// - e2e/fixtures/e2e-guard.ts(규칙 e2e-guard-rules.mjs — scripts/test-record.mjs 도 같이 씀): 확인용 강제 실패 변수가 관문 실행(CI · ci:e2e · trace:test · test:record)에 들어오면 시작 전에 거부
// - 수정 5(TP113-10 · 06 · 11): 초기화 대상 DB 와 잠금 키 일치 검사 · 초기화 자식의 부모 종료 감지(e2e/fixtures/parent-watch.mjs) · test:record 시험은 임시 저장소에서만
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { linkDeps, removeRepo } from './temp-repo-deps';
import { adminUrl, assertLockTarget, LOCK_MISMATCH, lockKey, PARALLEL_RESET } from '../../e2e/fixtures/db-lock';
import { FAIL_VARS, gateRunProblems } from '../../e2e/fixtures/e2e-guard';

const INT64_MIN = -(2n ** 63n);
const INT64_MAX = 2n ** 63n - 1n;

describe('[TP113-06][T-P1-13c] 시나리오 DB 초기화 잠금 키 · 관리 DB', () => {
  it('[TP113-06] 잠금 키는 DB 이름에서 만든 고정 값(같은 이름 = 같은 키, 다른 worktree DB = 다른 키) · Postgres bigint 범위', () => {
    const a = lockKey('neodb_jake0415_t_p1_13_f3903e77791c');
    expect(lockKey('neodb_jake0415_t_p1_13_f3903e77791c')).toBe(a);
    expect(lockKey('neodb_jake0415_t_p1_16_0a1b2c3d4e5f')).not.toBe(a);
    expect(lockKey('neodb_gate')).not.toBe(a);
    for (const k of [a, lockKey('neodb_gate'), lockKey('')]) {
      expect(typeof k).toBe('bigint');
      expect(k >= INT64_MIN && k <= INT64_MAX).toBe(true);
    }
  });

  it('[TP113-06] 잠금은 다시 만들어지는 대상 DB가 아니라 늘 있는 관리 DB(postgres)에서 잡는다 — 접속 계정 · 주소는 그대로', () => {
    const url = 'postgres://neodb_app:p%40ss@localhost:55432/neodb_jake0415_t_p1_13_f3903e77791c?sslmode=disable';
    const u = new URL(adminUrl(url));
    expect(u.pathname).toBe('/postgres');
    expect([u.username, u.password, u.hostname, u.port, u.search]).toEqual(['neodb_app', 'p%40ss', 'localhost', '55432', '?sslmode=disable']);
  });

  it('[TP113-06] 못 잡을 때 문구는 설정 확인 안내(chromium-db 프로젝트 workers 1)', () => {
    expect(PARALLEL_RESET).toBe('병렬 초기화 — 설정 확인: chromium-db 프로젝트 workers 1');
  });
});

describe('[TP113-08] 확인용 강제 실패 변수는 관문 실행에서 시작 전에 거부', () => {
  const FAIL = { NEODB_E2E_FAIL_AT: 's13:역할을 빼고' };
  it('[TP113-08] 강제 실패 변수 목록에 NEODB_E2E_FAIL_AT 가 있다', () => {
    expect(FAIL_VARS).toContain('NEODB_E2E_FAIL_AT');
  });
  it.each([
    ['CI', { CI: 'true' }],
    ['CI=1', { CI: '1' }],
    ['ci:e2e(NEODB_CI_RUN)', { NEODB_CI_RUN: 'ci-20261206' }],
    ['ci:e2e(npm 스크립트)', { npm_lifecycle_event: 'ci:e2e' }],
    ['trace:test(NEODB_ALLURE_RESULTS)', { NEODB_ALLURE_RESULTS: 'C:/x/allure-results' }],
    ['trace:test(npm 스크립트)', { npm_lifecycle_event: 'trace:test' }],
    ['test:record(npm 스크립트)', { npm_lifecycle_event: 'test:record' }],
  ])('[TP113-08] %s 실행에 NEODB_E2E_FAIL_AT 가 있으면 거부 이유를 돌려준다', (_name, gate) => {
    const p = gateRunProblems({ ...gate, ...FAIL });
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/NEODB_E2E_FAIL_AT.*관문 실행/);
  });
  it('[TP113-08] 관문 실행이 아니면(로컬 확인 실행) 허용 · 관문 실행이어도 변수가 없거나 비었으면 허용', () => {
    expect(gateRunProblems({ ...FAIL })).toEqual([]);
    expect(gateRunProblems({ ...FAIL, CI: 'false' })).toEqual([]);
    expect(gateRunProblems({ ...FAIL, npm_lifecycle_event: 'e2e' })).toEqual([]);
    expect(gateRunProblems({ CI: 'true', NEODB_CI_RUN: 'x', npm_lifecycle_event: 'trace:test' })).toEqual([]);
    expect(gateRunProblems({ CI: 'true', NEODB_E2E_FAIL_AT: '' })).toEqual([]);
  });
  it('[TP113-08] playwright.config.ts 가 시작 전에 막는다 · 실행 ID 변수(NEODB_E2E_RUN)는 두지 않는다', () => {
    const src = readFileSync(join(__dirname, '../../playwright.config.ts'), 'utf8');
    expect(src).toMatch(/gateRunProblems\(process\.env\)/);
    expect(src).not.toMatch(/NEODB_E2E_RUN/);
  });
});

describe('[TP113-10] 초기화 대상 DB 이름과 잠금 키가 같아야 명령을 실행한다', () => {
  const db = 'neodb_jake0415_t_p1_13_f3903e77791c';
  it('[TP113-10] 잠금 DB · 키(DB 이름에서 만든 키)가 대상 DB 와 같으면 통과', () => {
    expect(() => assertLockTarget({ db, key: lockKey(db) }, db)).not.toThrow();
  });
  it('[TP113-10] 대상 DB 가 잠근 DB 와 다르면(시험용 키로 실제 DB 를 초기화하려는 경우) 던진다 — 대상 · 잠금 이름을 밝힌다', () => {
    const t = `${db}__locktest_ab12cd34`;
    expect(() => assertLockTarget({ db: t, key: lockKey(t) }, db)).toThrow(LOCK_MISMATCH);
    expect(() => assertLockTarget({ db: t, key: lockKey(t) }, db)).toThrow(new RegExp(`${db}.*${t}|${t}.*${db}`));
  });
  it('[TP113-10] 이름은 같아도 키가 그 이름에서 만든 키가 아니면 던진다', () => {
    expect(() => assertLockTarget({ db, key: lockKey('neodb_gate') }, db)).toThrow(LOCK_MISMATCH);
  });
  it('[TP113-10] 대상 DB 이름이 비었으면 던진다', () => {
    expect(() => assertLockTarget({ db, key: lockKey(db) }, '')).toThrow(LOCK_MISMATCH);
  });
});

describe('[TP113-06] 초기화 자식은 부모(잠금을 쥔 작업자)가 죽으면 다음 명령 전에 멈춘다(D-013 범위 축소분)', () => {
  const WATCH = pathToFileURL(join(__dirname, '../../e2e/fixtures/parent-watch.mjs')).href;
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  const until = async (ok: () => boolean, ms: number) => {
    const end = Date.now() + ms;
    while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
    return ok();
  };
  // 초기화 자식 자리 — 명령(exec)마다 단계 표시 파일을 쓰고 0.8초 걸리는 명령을 돌린다(scripts/e2e-db-reset.mjs 와 같은 withParentWatch 감싸기)
  const setup = () => {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-pwatch-'));
    dirs.push(dir);
    writeFileSync(
      join(dir, 'child.mjs'),
      [
        `import { writeFileSync } from 'node:fs';`,
        `import { spawnSync } from 'node:child_process';`,
        `import { join } from 'node:path';`,
        `import { withParentWatch } from ${JSON.stringify(WATCH)};`,
        `const dir = process.argv[2];`,
        `const deps = withParentWatch({ exec: (cmd, args) => { writeFileSync(join(dir, args[0]), 'ran'); spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 800)']); return { code: 0 }; } });`,
        `for (const step of ['step1', 'step2', 'step3']) deps.exec('psql', [step]);`,
        `writeFileSync(join(dir, 'done'), 'ok');`,
      ].join('\n'),
    );
    // 잠금을 쥔 작업자 자리 — DbLock.run 과 같은 stdio(IPC 채널 포함)로 자식을 띄우고 pid 를 알린 뒤 기다린다
    writeFileSync(
      join(dir, 'parent.mjs'),
      [
        `import { spawn } from 'node:child_process';`,
        `const ch = spawn(process.execPath, [process.argv[2], process.argv[3]], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true });`,
        `process.stdout.write(String(ch.pid) + '\\n');`,
        `ch.on('exit', (c) => process.exit(c ?? 1));`,
      ].join('\n'),
    );
    return dir;
  };
  const startParent = async (dir: string) => {
    const p = spawn(process.execPath, [join(dir, 'parent.mjs'), join(dir, 'child.mjs'), dir], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    const childPid = await new Promise<number>((ok, bad) => {
      let out = '';
      p.stdout.on('data', (d) => {
        out += d;
        if (out.includes('\n')) ok(Number(out.trim()));
      });
      p.on('exit', () => bad(new Error('부모가 자식 pid 를 알리기 전에 끝났다')));
    });
    return { p, childPid };
  };
  const has = (dir: string, f: string) => existsSync(join(dir, f));

  it('[TP113-06] 부모를 강제 종료하면 자식은 실행 중이던 명령 뒤 다음 명령을 시작하지 않고 끝난다(다음 단계 표시 없음)', async () => {
    const dir = setup();
    const { p, childPid } = await startParent(dir);
    expect(await until(() => has(dir, 'step1'), 5_000), '첫 명령 시작').toBe(true);
    p.kill('SIGKILL'); // 부모만 강제 종료(자식 트리는 건드리지 않는다)
    expect(await until(() => !alive(childPid), 5_000), '자식이 스스로 끝났다').toBe(true);
    await new Promise((r) => setTimeout(r, 1_000));
    expect(has(dir, 'step2'), '다음 단계 표시를 남기지 않는다').toBe(false);
    expect(has(dir, 'step3')).toBe(false);
    expect(has(dir, 'done')).toBe(false);
  }, 20_000);

  it('[TP113-06] 대조 — 부모가 살아 있으면 모든 명령을 끝까지 실행한다', async () => {
    const dir = setup();
    const { p } = await startParent(dir);
    expect(await until(() => has(dir, 'done'), 10_000), '끝까지 실행').toBe(true);
    expect(['step1', 'step2', 'step3'].every((f) => has(dir, f))).toBe(true);
    await until(() => p.exitCode !== null, 3_000);
  }, 20_000);

  it('[TP113-06] IPC 채널 없이 띄우면(npm run e2e:db:reset 직접 실행) 감시하지 않고 그대로 실행한다', () => {
    const dir = setup();
    const r = spawnSync(process.execPath, [join(dir, 'child.mjs'), dir], { stdio: 'ignore', windowsHide: true, timeout: 10_000 });
    expect(r.status).toBe(0);
    expect(['step1', 'step2', 'step3', 'done'].every((f) => has(dir, f))).toBe(true);
  }, 20_000);

  it('[TP113-06] scripts/e2e-db-reset.mjs 는 명령 실행 의존성을 withParentWatch 로 감싼다', () => {
    const src = readFileSync(join(__dirname, '../e2e-db-reset.mjs'), 'utf8');
    expect(src).toMatch(/import \{ withParentWatch \} from '\.\.\/e2e\/fixtures\/parent-watch\.mjs'/);
    expect(src).toMatch(/runReset\(process\.argv\.slice\(2\), withParentWatch\(nodeResetDeps\(root\)\)\)/);
  });
});

describe('[TP113-08][TP113-11] test:record 진입점도 확인용 강제 실패 변수가 있으면 기록을 쓰기 전에 거부 — 임시 저장소에서만 시험', () => {
  const ROOT = join(__dirname, '../..');
  const REAL_OUT = join(ROOT, 'docs', 'impl', 'test-runs');
  const SCRIPTS = ['test-record.mjs', 'test-record-lib.mjs', 'trace-runner.mjs', 'trace-lib.mjs', 'vitest-task-reporter.mjs'];
  const RUN = '2026-12-06T01-02-03-004Z';
  const roots: string[] = [];
  afterEach(() => {
    for (const r of roots.splice(0)) removeRepo(r);
  });
  // 스크립트 · 관문 규칙을 임시 저장소에 복사한다 — 기준 폴더(root)는 스크립트 위치에서 정해지므로 실제 docs/impl/test-runs 를 건드리지 않는다
  const fakeRepo = () => {
    const root = mkdtempSync(join(tmpdir(), 'neodb-rec-guard-'));
    roots.push(root);
    mkdirSync(join(root, 'scripts'));
    for (const f of SCRIPTS) writeFileSync(join(root, 'scripts', f), readFileSync(join(ROOT, 'scripts', f)));
    linkDeps(root); // trace-lib 가 불러오는 typescript(T-P4-009a)
    mkdirSync(join(root, 'e2e', 'fixtures'), { recursive: true });
    writeFileSync(join(root, 'e2e', 'fixtures', 'e2e-guard-rules.mjs'), readFileSync(join(ROOT, 'e2e', 'fixtures', 'e2e-guard-rules.mjs')));
    mkdirSync(join(root, 'docs', 'impl', 'test-runs'), { recursive: true });
    // 최근 실행 하나(meta 만 — 결과 파일이 없으면 실패 요약으로라도 기록한다)
    const run = join(root, '.trace', 'runs', RUN);
    mkdirSync(run, { recursive: true });
    writeFileSync(join(run, 'meta.json'), JSON.stringify({ state: 'done', at: '2026-12-06T01:02:03.004Z', finishedAt: '2026-12-06T01:02:13.004Z', commit: 'abc1234', dirty: false, inputsHash: 'h', changedDuringRun: false, runners: { vitest: 0, integration: 0 }, runnerResults: { vitest: true, integration: true }, runnersOk: true }));
    return root;
  };
  const outOf = (root: string) => readdirSync(join(root, 'docs', 'impl', 'test-runs')).sort();
  const realOut = () => (existsSync(REAL_OUT) ? readdirSync(REAL_OUT).sort() : []);
  // npm 을 거치지 않은 직접 실행(npm_lifecycle_event 없음)도 막는다 — 관문 표시가 없는 깨끗한 환경
  const cli = (root: string, argv: string[], extra: Record<string, string> = {}) =>
    spawnSync(process.execPath, [join(root, 'scripts', 'test-record.mjs'), ...argv], { cwd: root, env: { PATH: process.env.PATH ?? '', ...extra }, encoding: 'utf8' });
  const ARGS = { task: ['--task', 'TP113-08-guard', '--gate', 'G1', '--round', '1'], index: ['--index'] };

  it.each([
    ['기록(--task)', ARGS.task],
    ['목록(--index)', ARGS.index],
  ])('[TP113-08] %s — NEODB_E2E_FAIL_AT 가 있으면 종료 1 · e2e-guard 와 같은 문구 · 아무 파일도 쓰지 않는다', (_name, argv) => {
    const root = fakeRepo();
    const real = realOut();
    const r = cli(root, argv, { NEODB_E2E_FAIL_AT: 's13:역할을 빼고' });
    expect(r.status, r.stdout + r.stderr).toBe(1);
    expect(r.stderr).toMatch(/NEODB_E2E_FAIL_AT=s13:역할을 빼고 는 확인용 강제 실패 변수다 — 관문 실행\(test:record\)에서는 쓸 수 없다/);
    expect(r.stdout).not.toMatch(/요약 만듦|목록 다시 만듦/);
    expect(outOf(root), '임시 저장소에 기록 · 목록이 생기지 않았다').toEqual([]);
    expect(realOut(), '실제 docs/impl/test-runs 는 그대로').toEqual(real);
  });

  it.each([
    ['기록(--task)', ARGS.task, (files: string[]) => files.length === 2 && files.some((f) => /_TP113-08-guard_.+\.md$/.test(f)) && files.some((f) => /_TP113-08-guard_.+\.json$/.test(f))],
    ['목록(--index)', ARGS.index, (files: string[]) => files.length === 1 && files[0] === 'README.md'],
  ])('[TP113-11] 대조 — 변수가 없으면 %s 를 임시 저장소에만 쓴다(실제 docs/impl/test-runs 는 그대로)', (_name, argv, ok) => {
    const root = fakeRepo();
    const real = realOut();
    const r = cli(root, argv);
    expect(r.stderr).not.toMatch(/NEODB_E2E_FAIL_AT/);
    expect(ok(outOf(root)), `임시 저장소 기록: ${outOf(root).join(', ')} / ${r.stdout}${r.stderr}`).toBe(true);
    expect(realOut(), '실제 docs/impl/test-runs 는 그대로').toEqual(real);
  });

  it('[TP113-11] 이 시험 파일은 실제 결과 폴더를 지우거나 고치지 않는다(정리 훅은 임시 저장소만)', () => {
    const src = readFileSync(__filename, 'utf8');
    expect(src).not.toMatch(/rmSync\(join\(OUT/);
    expect(src).not.toMatch(/writeFileSync\(join\(REAL_OUT/);
  });
});
