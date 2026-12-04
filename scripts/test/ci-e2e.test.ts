// T-P1-01b — npm run ci:e2e(scripts/ci-e2e-lib.mjs) 판정 · 흐름. 실제 서버 · DB · Playwright 없이 가짜 deps 로 확인한다.
// 결과 파일 없음 · 0건 · 실패 · 건너뜀 → 실패 / 서버 정리(실패해도) / 기본 체크아웃 판정 / 비밀 값 가림 / CRLF .env.
import { mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RESULT_FILE, checkoutPorts, cleanupServers, dbStep, gateEnvProblems, judgeReport, lineMasker, listeningPids, maskJson, maskText,
  mergedEnv, nodeCiDeps, parseCiArgs, probePort, runCiE2e, secretValues,
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
} from '../ci-e2e-lib.mjs';

const CWD = path.resolve('/wt/t-x');
const WT_DB = 'neodb_jake_t_x_0123456789ab';
const envText = (db = WT_DB, eol = '\r\n') => [
  `DATABASE_URL=postgres://neodb_app:app-pw-1@localhost:55432/${db}`,
  `DATABASE_OWNER_URL=postgres://neodb_owner:owner-pw-2@localhost:55432/${db}`,
  'API_PORT=4634', 'WEB_PORT=5634', 'TEST_PASSWORD=Test-Secret-9', '',
].join(eol);
const report = (stats: Record<string, number>, extra: Record<string, unknown> = {}) => JSON.stringify({ stats: { expected: 0, unexpected: 0, flaky: 0, skipped: 0, ...stats }, errors: [], suites: [], ...extra });

type Run = { cmd: string; args: string[]; env: Record<string, string | undefined> };
type FakeOpts = {
  worktree?: boolean; env?: string; envAfterDb?: string; dbCode?: number; e2eCode?: number; e2eThrows?: boolean;
  result?: string | null; busyBefore?: number[]; stuckAfter?: number[]; killFrees?: boolean; procEnv?: Record<string, string>;
};
function fake(o: FakeOpts = {}) {
  const runs: Run[] = [];
  const logs: string[] = [];
  const files = new Map<string, string>();
  const killed: number[] = [];
  let envNow = o.env ?? envText();
  let e2eDone = false;
  const open = new Set<number>(o.busyBefore ?? []);
  const resultPath = path.join(CWD, RESULT_FILE);
  files.set(resultPath, 'stale'); // 지난 실행이 남긴 결과 — 지워져야 한다
  const deps = {
    cwd: CWD, platform: 'linux', env: o.procEnv ?? { PATH: '/bin', E2E_REUSE_SERVER: '1' },
    exec: (cmd: string, args: string[]) => {
      if (cmd !== 'git') throw new Error(`예상 밖 명령 ${cmd}`);
      const common = '/repo/.git';
      return { code: 0, stdout: `${o.worktree === false ? common : '/repo/.git/worktrees/t-x'}\n${common}\n`, stderr: '', args };
    },
    runStream: async (cmd: string, args: string[], { env }: { env: Record<string, string | undefined> }) => {
      runs.push({ cmd, args, env });
      if (args[1] !== 'e2e') {
        if (o.envAfterDb) envNow = o.envAfterDb;
        return o.dbCode ?? 0;
      }
      e2eDone = true;
      for (const p of o.stuckAfter ?? []) open.add(p);
      if (o.e2eThrows) throw new Error('러너 시작 실패');
      if (o.result !== null) files.set(env.PLAYWRIGHT_JSON_OUTPUT_NAME as string, o.result ?? report({ expected: 3 }));
      return o.e2eCode ?? 0;
    },
    probePort: async (p: number) => open.has(p),
    killPort: (p: number) => { killed.push(p); if (o.killFrees !== false) open.delete(p); return [4242]; },
    readFile: (p: string) => {
      if (p === path.join(CWD, '.env')) return envNow;
      const s = files.get(p);
      if (s === undefined) throw new Error('ENOENT');
      return s;
    },
    writeFile: (p: string, s: string) => { files.set(p, s); },
    exists: (p: string) => files.has(p),
    remove: (p: string) => { files.delete(p); },
    sleep: async () => {},
    log: (s: string) => logs.push(s),
    error: (s: string) => logs.push(s),
  };
  return { deps, runs, logs, files, killed, resultPath, e2eDone: () => e2eDone };
}

describe('ci:e2e 판정 함수', () => {
  it('인자: --help 만 받고 그 밖은 거부', () => {
    expect(parseCiArgs([])).toEqual({ help: false });
    expect(parseCiArgs(['--help'])).toEqual({ help: true });
    expect(() => parseCiArgs(['--skip-db'])).toThrow(/모르는 인자/);
  });

  it('결과 판정: 파일 없음 · 0건 · 실패 · 건너뜀 · 불안정 · 전역 오류 · 종료 코드 ≠ 0 은 실패, 통과만 ok', () => {
    expect(judgeReport(null, 0)).toMatchObject({ ok: false, reasons: [expect.stringMatching(/실행되지 않았다/)] });
    expect(judgeReport(JSON.parse(report({})), 0)).toMatchObject({ ok: false, reasons: [expect.stringMatching(/시험 수 0/)] });
    expect(judgeReport(JSON.parse(report({ expected: 2, unexpected: 1 })), 1).reasons).toEqual(['Playwright 종료 코드 1', '실패 1']);
    expect(judgeReport(JSON.parse(report({ expected: 2, skipped: 1 })), 0)).toMatchObject({ ok: false, reasons: [expect.stringMatching(/건너뜀 1/)] });
    expect(judgeReport(JSON.parse(report({ expected: 2, flaky: 1 })), 0).ok).toBe(false);
    expect(judgeReport(JSON.parse(report({ expected: 2 }, { errors: [{ message: 'x' }] })), 0).reasons).toEqual(['전역 오류 1']);
    expect(judgeReport({ suites: [] }, 0).reasons).toContain('결과 파일에 stats 가 없다');
    expect(judgeReport(JSON.parse(report({ expected: 2 })), 1).ok).toBe(false);
    expect(judgeReport(JSON.parse(report({ expected: 5 })), 0)).toEqual({ ok: true, counts: { passed: 5, failed: 0, flaky: 0, skipped: 0, total: 5 }, reasons: [] });
  });

  it('DB 준비: worktree 는 e2e:db:reset, 기본 체크아웃은 e2e:db:prepare', () => {
    expect(dbStep(true).script).toBe('e2e:db:reset');
    expect(dbStep(false).script).toBe('e2e:db:prepare');
  });

  it('관문 DB 확인: 두 주소 모두 neodb_gate 여야', () => {
    expect(gateEnvProblems(mergedEnv(envText('neodb_gate'), {}))).toEqual([]);
    const p = gateEnvProblems(mergedEnv(envText('neodb'), {}));
    expect(p).toHaveLength(2);
    expect(p[0]).toMatch(/--write-env/);
  });

  it('포트: 환경 > .env(CRLF 포함) > 기본값, 숫자가 아니면 던진다', () => {
    expect(checkoutPorts(mergedEnv(envText(), {}))).toEqual({ API_PORT: 4634, WEB_PORT: 5634 });
    expect(checkoutPorts(mergedEnv(envText(), { API_PORT: '4999' }))).toEqual({ API_PORT: 4999, WEB_PORT: 5634 });
    expect(checkoutPorts({})).toEqual({ API_PORT: 4310, WEB_PORT: 5173 });
    expect(() => checkoutPorts({ WEB_PORT: 'abc' })).toThrow(/WEB_PORT/);
  });

  it('비밀 값: TEST_PASSWORD · 주소 비밀번호(인코딩 전후)를 모으고 콘솔 · JSON 에서 가린다', () => {
    const env = mergedEnv(envText(), { X_URL: 'postgres://u:p%40ss-word@h/db', SHORT_TOKEN: 'ab' });
    const vals = secretValues(env);
    expect(vals).toEqual(expect.arrayContaining(['Test-Secret-9', 'app-pw-1', 'owner-pw-2', 'p%40ss-word', 'p@ss-word']));
    expect(vals).not.toContain('ab');
    expect(maskText('fill Test-Secret-9 then app-pw-1\r\n', vals)).toBe('fill [가림] then [가림]\r\n');
    expect(maskText('password: hunter2', [])).toBe('password: [가림]'); // 낱말 기준 가림(redactSecrets 재사용)
    const quoted = 'a"b\\c-secret';
    const json = JSON.stringify({ out: `x ${quoted} y`, n: 1 });
    expect(maskJson(json, [quoted])).toBe(JSON.stringify({ out: 'x [가림] y', n: 1 }));
  });

  it('줄 단위 가림: 값이 조각으로 나뉘어 들어와도 새지 않는다', () => {
    const out: string[] = [];
    const m = lineMasker((s: string) => out.push(s), ['Test-Secret-9']);
    m.push('login Test-');
    expect(out).toEqual([]);
    m.push('Secret-9 ok\nnext ');
    m.push('line');
    m.end();
    expect(out.join('')).toBe('login [가림] ok\nnext line');
  });

  it('netstat 출력(CRLF)에서 그 포트 LISTENING PID 만', () => {
    const text = [
      '  Proto  Local Address          Foreign Address        State           PID',
      '  TCP    0.0.0.0:4634           0.0.0.0:0              LISTENING       111',
      '  TCP    [::1]:5634             [::]:0                 LISTENING       222',
      '  TCP    127.0.0.1:46340        0.0.0.0:0              LISTENING       333',
      '  TCP    127.0.0.1:5000         127.0.0.1:4634         ESTABLISHED     444',
    ].join('\r\n');
    expect(listeningPids(text, 4634)).toEqual([111]);
    expect(listeningPids(text, 5634)).toEqual([222]);
  });

  it('서버 정리: 닫히면 그대로, 남으면 끝내고 다시 확인, 그래도 남으면 그 포트를 돌려준다', async () => {
    const f = fake({});
    expect(await cleanupServers(f.deps, [4634, 5634], { tries: 2, delayMs: 0 })).toEqual([]);
    expect(f.killed).toEqual([]);
    const g = fake({ busyBefore: [5634] });
    expect(await cleanupServers(g.deps, [4634, 5634], { tries: 2, delayMs: 0 })).toEqual([]);
    expect(g.killed).toEqual([5634]);
    const h = fake({ busyBefore: [5634], killFrees: false });
    expect(await cleanupServers(h.deps, [4634, 5634], { tries: 2, delayMs: 0 })).toEqual([5634]);
  });
});

describe('ci:e2e 흐름(가짜 deps)', () => {
  it('worktree: e2e:db:reset → e2e, 결과 3건 통과면 0 · 재사용 끔 · 결과 경로 지정 · 지난 결과 지움', async () => {
    const f = fake({});
    expect(await runCiE2e([], f.deps)).toBe(0);
    expect(f.runs.map((r) => r.args.join(' '))).toEqual(['run e2e:db:reset', 'run e2e']);
    const e2e = f.runs[1].env;
    expect(e2e.E2E_REUSE_SERVER).toBeUndefined();
    expect(e2e.PLAYWRIGHT_JSON_OUTPUT_NAME).toBe(f.resultPath);
    expect(f.logs.join('\n')).toMatch(/시험 3\(통과 3 · 실패 0 · 불안정 0 · 건너뜀 0\)/);
    expect(f.logs.join('\n')).toContain(`접속 DB: ${WT_DB}`);
  });

  it('결과 파일 없음(러너 종료 0이어도) → 실패 — 지난 결과를 이번 결과로 세지 않는다', async () => {
    const f = fake({ result: null });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.logs.join('\n')).toMatch(/결과 파일이 없거나 읽을 수 없다/);
  });

  it('0건 → 실패', async () => {
    const f = fake({ result: report({}) });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.logs.join('\n')).toMatch(/시험 수 0/);
  });

  it('실패한 시험 → 실패, 서버 정리는 한다', async () => {
    const f = fake({ result: report({ expected: 2, unexpected: 1 }), e2eCode: 1, stuckAfter: [4634] });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.killed).toEqual([4634]);
    expect(f.logs.join('\n')).toMatch(/Playwright 종료 코드 1 \/ 실패 1/);
  });

  it('러너가 던져도 서버 정리 뒤 실패로 끝난다', async () => {
    const f = fake({ e2eThrows: true, stuckAfter: [5634] });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.logs.join('\n')).toMatch(/실행 오류: 러너 시작 실패/);
    expect(f.killed).toEqual([5634]);
  });

  it('정리 뒤에도 포트가 남으면 시험이 통과해도 실패', async () => {
    const f = fake({ stuckAfter: [4634], killFrees: false });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.logs.join('\n')).toMatch(/서버 정리 실패 — 포트 4634/);
  });

  it('이미 서버가 떠 있으면 E2E 를 돌리지 않고 실패(재사용 안 함)', async () => {
    const f = fake({ busyBefore: [5634] });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.e2eDone()).toBe(false);
    expect(f.killed).toEqual([]);
    expect(f.logs.join('\n')).toMatch(/포트 5634 에 이미 서버가 떠 있다/);
  });

  it('DB 준비 실패(TEMPLATE 없음 등) → E2E 를 돌리지 않고 실패 + --snapshot 안내', async () => {
    const f = fake({ dbCode: 1 });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.e2eDone()).toBe(false);
    expect(f.logs.join('\n')).toMatch(/e2e:db:reset -- --snapshot/);
  });

  it('기본 체크아웃: e2e:db:prepare, .env 가 neodb_gate 가 아니면 E2E 전에 실패', async () => {
    const f = fake({ worktree: false, env: envText('neodb') });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.runs.map((r) => r.args[1])).toEqual(['e2e:db:prepare']);
    expect(f.logs.join('\n')).toMatch(/neodb_gate 가 아니다/);
  });

  it('기본 체크아웃: 준비 뒤 .env 를 다시 읽어 neodb_gate 면 E2E 까지 통과', async () => {
    const f = fake({ worktree: false, env: envText('neodb'), envAfterDb: envText('neodb_gate', '\n') });
    expect(await runCiE2e([], f.deps)).toBe(0);
    expect(f.runs.map((r) => r.args[1])).toEqual(['e2e:db:prepare', 'e2e']);
    expect(f.logs.join('\n')).toContain('접속 DB: neodb_gate');
  });

  it('비밀 값은 콘솔 · 결과 JSON 에서 가린다', async () => {
    const f = fake({ result: report({ expected: 1 }, { note: 'typed Test-Secret-9 into owner-pw-2' }) });
    expect(await runCiE2e([], f.deps)).toBe(0);
    const saved = f.files.get(f.resultPath) as string;
    expect(saved).not.toMatch(/Test-Secret-9|owner-pw-2/);
    expect(JSON.parse(saved).note).toBe('typed [가림] into [가림]');
  });

  it('.env 없음 · 인자 오류 · --help', async () => {
    const f = fake({});
    f.deps.readFile = () => { throw new Error('ENOENT'); };
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(await runCiE2e(['--x'], fake({}).deps)).toBe(2);
    const h = fake({});
    expect(await runCiE2e(['--help'], h.deps)).toBe(0);
    expect(h.logs[0]).toMatch(/사용법: npm run ci:e2e/);
  });

  it('git 판정 실패 → 실패', async () => {
    const f = fake({});
    f.deps.exec = () => ({ code: 128, stdout: '', stderr: 'not a git repo', args: [] });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.runs).toEqual([]);
  });
});

describe('ci:e2e 실제 Node 연결(앱 서버 없이)', () => {
  it('probePort: 듣는 소켓이 있으면 true, 닫으면 false', async () => {
    const srv = net.createServer();
    await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', () => ok()));
    const port = (srv.address() as net.AddressInfo).port;
    expect(await probePort(port)).toBe(true);
    await new Promise<void>((ok) => srv.close(() => ok()));
    expect(await probePort(port)).toBe(false);
  });

  it('nodeCiDeps: 파일 · git 실행 · 줄 단위 가림 스트림 · 종료 코드', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'ci-e2e-'));
    try {
      const d = nodeCiDeps(dir);
      const f = path.join(dir, 'a.txt');
      d.writeFile(f, 'x');
      expect(d.exists(f)).toBe(true);
      expect(d.readFile(f)).toBe('x');
      d.remove(f);
      expect(d.exists(f)).toBe(false);
      expect(d.exec('git', ['--version']).code).toBe(0);
      expect(d.killPort(1)).toEqual([]); // 듣는 프로세스가 없는 포트 — 끝낼 것 없음
      const chunks: string[] = [];
      const orig = process.stdout.write.bind(process.stdout);
      process.stdout.write = ((s: string) => { chunks.push(String(s)); return true; }) as typeof process.stdout.write;
      let code: number;
      try {
        code = await d.runStream(process.execPath, ['-e', "console.log('pw Top-Secret-7'); process.exit(3)"], { env: process.env, values: ['Top-Secret-7'] });
      } finally { process.stdout.write = orig; }
      expect(code).toBe(3);
      expect(chunks.join('')).toMatch(/pw \[가림\]/);
      expect(chunks.join('')).not.toMatch(/Top-Secret-7/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
