// T-P1-01b — npm run ci:e2e(scripts/ci-e2e-lib.mjs) 판정 · 흐름. 실제 서버 · DB · Playwright 없이 가짜 deps 로 확인한다.
// 결과 파일 없음 · 0건 · 실패 · 건너뜀 → 실패 / 서버 정리(실패해도) / 기본 체크아웃 판정 / 비밀 값 가림 / CRLF .env.
// 수정 1(TP101B-01 ~ 06): 소유 확인한 프로세스만 정리 · 재사용 0 명시 · 시험별 판정(test.fail · fixme · 프로젝트별 0건) ·
// .env 와 자식 환경 주소를 따로 검사 + 실제 접속 DB 확인 · 파일 · 프로세스 비밀 모두 가림 + 원본은 임시 경로 · 구조 보존 가림.
// 수정 2(TP101B-01 · 04 · 05 · 07 · 08): 끄기 직전 재확인(실제 프로세스) · /readyz 뒤 고유 이름 세션 · 실제 Playwright 리포터 ·
// 실제 파일 시스템 첫 게시 · 미배정 MS fixme 거부.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RESULT_FILE, checkoutPorts, cleanupServers, dbStep, dbTargetProblems, judgeReport, lineMasker, listeningPids, maskJsonValue, maskText,
  e2eChildEnv, mergedEnv, deferralRowsOf, nodeCiDeps, publishResult, sameProcess, urlAppNameProblems, parseCiArgs, parseProcessTable, probePort, processOwner, runCiE2e, secretValues, shortSecretHits,
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
} from '../ci-e2e-lib.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { registryKey } from '../e2e-db-reset-lib.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { ciServerEnv } from '../playwright-reporters.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { deferralRowPhases, playwrightOutcome } from '../test-record-lib.mjs';

const CWD = path.resolve('/wt/t-x');
const COMMON = path.resolve('/repo/.git');
const WT_DB = 'neodb_jake_t_x_0123456789ab';
const envText = (db = WT_DB, eol = '\r\n', pw = 'Test-Secret-9') => [
  `DATABASE_URL=postgres://neodb_app:app-pw-1@localhost:55432/${db}`,
  `DATABASE_OWNER_URL=postgres://neodb_owner:owner-pw-2@localhost:55432/${db}`,
  'API_PORT=4634', 'WEB_PORT=5634', `TEST_PASSWORD=${pw}`, '',
].join(eol);

type T = { projectName?: string; expectedStatus?: string; status?: string; annotations?: { type: string }[]; results?: { status: string }[] };
const pass = (projectName = 'chromium'): T => ({ projectName, expectedStatus: 'passed', status: 'expected', annotations: [], results: [{ status: 'passed' }] });
const failT = (): T => ({ projectName: 'chromium', expectedStatus: 'passed', status: 'unexpected', annotations: [], results: [{ status: 'failed' }] });
const expFail = (): T => ({ projectName: 'chromium', expectedStatus: 'failed', status: 'expected', annotations: [], results: [{ status: 'failed' }] });
const fixme = (): T => ({ projectName: 'chromium', expectedStatus: 'skipped', status: 'skipped', annotations: [{ type: 'fixme' }], results: [{ status: 'skipped' }] });
const skipT = (): T => ({ projectName: 'chromium', expectedStatus: 'skipped', status: 'skipped', annotations: [{ type: 'skip' }], results: [{ status: 'skipped' }] });
const spec = (title: string, tests: T[], line = 1) => ({ title, file: 'smoke/a.spec.ts', line, column: 1, tests });
const pwReport = (specs: ReturnType<typeof spec>[], extra: Record<string, unknown> = {}) => ({
  config: { rootDir: '/wt/t-x/e2e', projects: [{ name: 'chromium' }] },
  suites: specs.length ? [{ title: 'smoke/a.spec.ts', file: 'smoke/a.spec.ts', specs, suites: [] }] : [],
  errors: [], stats: {}, ...extra,
});
const okReport = (n = 3, extra: Record<string, unknown> = {}) => JSON.stringify(pwReport(Array.from({ length: n }, (_, i) => spec(`t${i}`, [pass()], i + 1)), extra));

type Run = { cmd: string; args: string[]; env: Record<string, string | undefined> };
type Proc = { pid: number; ppid: number; start: number | bigint };
type FakeOpts = {
  worktree?: boolean; env?: string; envAfterDb?: string; dbCode?: number; e2eCode?: number; e2eThrows?: boolean;
  result?: string | null; busyBefore?: number[]; stuckAfter?: number[]; killFrees?: boolean; procEnv?: Record<string, string>;
  registry?: string | null; currentDb?: Record<string, string>; sessionDbs?: string[];
  /** /readyz 응답 차례(틱마다 하나, 마지막 값 반복) · 틱 수 · 고유 이름이 아닌 세션(공유 이름 · 다른 자식)의 DB */
  readyz?: number[]; ticks?: number; otherSessionDbs?: string[];
  /** 끄기 직전 다시 읽을 때의 프로세스 표(PID 재사용 흉내) */
  tableAtKill?: Proc[];
  /** E2E 가 끝난 뒤 포트를 듣는 프로세스 — 기본: 이번 실행 자식의 자손(소유) */
  foreignListener?: boolean;
};
const ROOT_PID = 900;
function fake(o: FakeOpts = {}) {
  const runs: Run[] = [];
  const logs: string[] = [];
  const files = new Map<string, string>();
  const killed: number[] = [];
  const order: string[] = [];
  let readyOk = false;
  const readyz = [...(o.readyz ?? [200])];
  const removedDirs: string[] = [];
  let envNow = o.env ?? envText();
  let e2eDone = false;
  const open = new Set<number>(o.busyBefore ?? []);
  const resultPath = path.join(CWD, RESULT_FILE);
  const tmp = path.resolve('/tmp/ci-e2e-x');
  files.set(resultPath, 'stale'); // 지난 실행이 남긴 결과 — 지워져야 한다
  if (o.registry !== null) files.set(path.join(COMMON, 'neodb-worktrees.json'), o.registry ?? `\uFEFF${JSON.stringify({ [registryKey(CWD, 'linux')]: { db: WT_DB } })}`);
  // 프로세스 표: 900(npm) → 901(playwright) → 902(api 서버, 4634 · 5634 를 듣는다). 777 = 남의 프로세스(실행 전부터)
  let table: Proc[] = [{ pid: 1, ppid: 0, start: 1 }, { pid: 777, ppid: 1, start: 5 }];
  const listener = () => (o.foreignListener ? 777 : 902);
  const deps = {
    cwd: CWD, platform: 'linux', env: o.procEnv ?? { PATH: '/bin', E2E_REUSE_SERVER: '1' },
    exec: (cmd: string, args: string[]) => {
      if (cmd !== 'git') throw new Error(`예상 밖 명령 ${cmd}`);
      const gitDir = o.worktree === false ? COMMON : path.join(COMMON, 'worktrees/t-x');
      return { code: 0, stdout: `${CWD}\n${gitDir}\n${COMMON}\n`, stderr: '', args };
    },
    runStream: async (cmd: string, args: string[], { env, onSpawn }: { env: Record<string, string | undefined>; onSpawn?: (pid: number) => void }) => {
      runs.push({ cmd, args, env });
      if (args[1] !== 'e2e') {
        if (o.envAfterDb) envNow = o.envAfterDb;
        return o.dbCode ?? 0;
      }
      e2eDone = true;
      table = [...table, { pid: ROOT_PID, ppid: 1, start: 100 }];
      onSpawn?.(ROOT_PID);
      await new Promise((r) => setTimeout(r, 0));
      table = [...table, { pid: 901, ppid: ROOT_PID, start: 101 }, { pid: 902, ppid: 901, start: 102 }];
      for (let i = 0; i < (o.ticks ?? 1); i++) await tick?.();
      // 러너가 끝남 — npm · playwright 는 사라지고 서버(902)만 남을 수 있다
      table = table.filter((p) => p.pid !== ROOT_PID && p.pid !== 901);
      for (const p of o.stuckAfter ?? []) open.add(p);
      if (o.e2eThrows) throw new Error('러너 시작 실패');
      if (o.result !== null) files.set(env.PLAYWRIGHT_JSON_OUTPUT_FILE as string, o.result ?? okReport());
      return o.e2eCode ?? 0;
    },
    probePort: async (p: number) => open.has(p),
    processTable: async () => table,
    listeners: async (p: number) => (open.has(p) ? [listener()] : []),
    killIfSame: async (pid: number, want: Proc) => {
      const now = (o.tableAtKill ?? table).find((p) => p.pid === pid) ?? null;
      if (!sameProcess(want, now)) return { killed: false, now };
      killed.push(pid);
      if (o.killFrees !== false) for (const p of [...open]) open.delete(p);
      return { killed: true, now };
    },
    httpGet: async (url: string) => {
      const st = readyz.length > 1 ? (readyz.shift() as number) : readyz[0];
      order.push(`get ${url} ${st}`);
      if (st === 200) readyOk = true;
      return st;
    },
    every: (_ms: number, fn: () => Promise<void>) => { tick = fn; return () => { tick = null; }; },
    currentDb: async (url: string) => o.currentDb?.[url.includes('neodb_owner') ? 'DATABASE_OWNER_URL' : 'DATABASE_URL'] ?? new URL(url).pathname.slice(1),
    sessionDbs: async (_url: string, name: string) => {
      order.push(`session ${name}`);
      // 고유 이름 세션은 /readyz 로 API 풀이 붙은 뒤에만 보인다(늦은 연결)
      if (name !== 'neodb-ci-e2e-test-api' || !readyOk) return o.otherSessionDbs ?? [];
      return o.sessionDbs ?? [o.worktree === false ? 'neodb_gate' : WT_DB];
    },
    runId: () => 'neodb-ci-e2e-test',
    tempDir: () => tmp,
    removeDir: (p: string) => { removedDirs.push(p); for (const k of [...files.keys()]) if (k.startsWith(p)) files.delete(k); },
    readFile: (p: string) => {
      if (p === path.join(CWD, '.env')) return envNow;
      const s = files.get(p);
      if (s === undefined) throw new Error('ENOENT');
      return s;
    },
    makeDir: (p: string) => { order.push(`mkdir ${p}`); },
    writeFile: (p: string, s: string) => { files.set(p, s); },
    exists: (p: string) => files.has(p),
    remove: (p: string) => { files.delete(p); },
    sleep: async () => {},
    log: (s: string) => logs.push(s),
    error: (s: string) => logs.push(s),
  };
  let tick: (() => Promise<void>) | null = null;
  return { deps, runs, logs, files, killed, order, resultPath, tmp, removedDirs, e2eDone: () => e2eDone };
}

describe('ci:e2e 판정 함수', () => {
  it('인자: --help · --phase Pn 만 받고 그 밖은 거부', () => {
    expect(parseCiArgs([])).toEqual({ help: false, phase: 'P1' });
    expect(parseCiArgs(['--help'])).toMatchObject({ help: true });
    expect(parseCiArgs(['--phase', 'P3'])).toMatchObject({ phase: 'P3' });
    expect(() => parseCiArgs(['--phase', 'P9'])).toThrow(/단계/);
    expect(() => parseCiArgs(['--skip-db'])).toThrow(/모르는 인자/);
  });

  it('결과 판정: 파일 없음 · 시험 0건 · suites 빈 결과 · 실패 · 전역 오류 · 종료 코드 ≠ 0 은 실패, 통과만 ok', () => {
    expect(judgeReport(null, 0)).toMatchObject({ ok: false, reasons: [expect.stringMatching(/실행되지 않았다/)] });
    // TP101B-03: suites: [] 는 통과가 아니다(stats 수와 상관없이)
    const empty = judgeReport({ ...pwReport([]), stats: { expected: 5 } }, 0);
    expect(empty.ok).toBe(false);
    expect(empty.reasons.join(' / ')).toMatch(/시험 수 0/);
    const f = judgeReport(pwReport([spec('a', [pass()]), spec('b', [failT()], 2)]), 1);
    expect(f.ok).toBe(false);
    expect(f.reasons).toEqual(expect.arrayContaining(['Playwright 종료 코드 1', expect.stringMatching(/실패 1/)]));
    expect(judgeReport(pwReport([spec('a', [pass()])], { errors: [{ message: 'x' }] }), 0).reasons).toEqual(['전역 오류 1']);
    expect(judgeReport(pwReport([spec('a', [pass()])]), 1).ok).toBe(false);
    const ok = judgeReport(pwReport([spec('a', [pass()]), spec('b', [pass()], 2)]), 0);
    expect(ok).toMatchObject({ ok: true, reasons: [], counts: { total: 2, passed: 2, failed: 0, expectedFail: 0, skipped: 0, allowedFixme: 0 }, projects: { chromium: 2 } });
  });

  it('TP101B-03: test.fail(예상된 실패)이 섞이면 실패 — stats.expected 로 세지 않는다', () => {
    const v = judgeReport(pwReport([spec('a', [pass()]), spec('b', [expFail()], 2)], { stats: { expected: 2 } }), 0);
    expect(v.ok).toBe(false);
    expect(v.counts).toMatchObject({ passed: 1, expectedFail: 1 });
    expect(v.reasons.join(' / ')).toMatch(/예상된 실패\(test\.fail\) 1/);
  });

  // TPG6F31-01 — 보류 근거는 test:record 와 같은 원본 assign.json 판정(deferralRowPhases). src 가 없으면 원본 행 항목 = 추적표 값과 같게, null 이면 원본 항목 없음.
  type Row = { id: string; kind: string; phase?: string; tasks?: string[]; src?: { phase?: unknown; tasks?: unknown } | null };
  const TASKS = new Set(['T-P2-01', 'T-P1-03', 'T-P3-01']);
  const basis = (rows: Row[], tasks: Set<string> | null = TASKS) => deferralRowPhases(
    { screens: {}, rows: Object.fromEntries(rows.filter((r) => r.src !== null).map((r) => [r.id, r.src ?? { phase: r.phase, tasks: r.tasks }])) },
    { rows: rows.map(({ src: _src, ...r }) => r) }, tasks,
  );

  it('TP101B-03: 미래 단계 MS fixme 만 → 통과 + 목록 / 현재 단계 MS · 태그 없는 fixme · skip → 실패', () => {
    const ms = basis([{ id: 'MS-approvals-1', kind: 'MS', phase: 'P2', tasks: ['T-P2-01'] }, { id: 'MS-login-1', kind: 'MS', phase: 'P1', tasks: ['T-P1-03'] }, { id: 'BH-x-1', kind: 'BH', phase: 'P3', tasks: ['T-P3-01'] }]);
    const future = judgeReport(pwReport([spec('a', [pass()]), spec('결재함 [MS-approvals-1]', [fixme()], 2)]), 0, { phase: 'P1', rowPhases: ms });
    expect(future.ok).toBe(true);
    expect(future.counts).toMatchObject({ passed: 1, allowedFixme: 1, skipped: 0 });
    expect(future.allowedFixme).toEqual([{ file: 'smoke/a.spec.ts', line: 2, title: '결재함 [MS-approvals-1]', ids: ['MS-approvals-1'], phases: ['P2'] }]);
    // 같은 행이라도 그 단계 관문(P2)이면 막는다
    expect(judgeReport(pwReport([spec('a', [pass()]), spec('결재함 [MS-approvals-1]', [fixme()], 2)]), 0, { phase: 'P2', rowPhases: ms }).ok).toBe(false);
    const cur = judgeReport(pwReport([spec('a', [pass()]), spec('로그인 [MS-login-1]', [fixme()], 2)]), 0, { phase: 'P1', rowPhases: ms });
    expect(cur.ok).toBe(false);
    expect(cur.reasons.join(' / ')).toMatch(/건너뜀/);
    expect(judgeReport(pwReport([spec('a', [pass()]), spec('그냥 fixme', [fixme()], 2)]), 0, { phase: 'P1', rowPhases: ms }).ok).toBe(false);
    expect(judgeReport(pwReport([spec('a', [pass()]), spec('skip [MS-approvals-1]', [skipT()], 2)]), 0, { phase: 'P1', rowPhases: ms }).ok).toBe(false);
    expect(judgeReport(pwReport([spec('a', [pass()]), spec('결재함 [MS-approvals-1]', [fixme()], 2)]), 0, { phase: 'P1' }).ok).toBe(false); // 근거 없음 = 허용 없음
  });

  it('[TPG6F28-01] 뒤 단계에 배정된 행이면 종류(MD · RBAC · BH)와 상관없이 fixme 허용 — 지금 단계 · 미배정 · 섞임은 불허', () => {
    const rows = basis([
      { id: 'MD-07', kind: 'META', phase: 'P3', tasks: ['P3:용어 자동분석'] }, { id: 'R-20', kind: 'RBAC', phase: 'P6', tasks: ['P6:운영 준비'] },
      { id: 'BH-x-1', kind: 'BH', phase: 'P3', tasks: ['T-P3-01'] }, { id: 'MD-36', kind: 'META', phase: 'P2', tasks: ['T-P2-01'] },
      { id: 'MD-99', kind: 'META', phase: 'P3', tasks: [] },
    ]);
    const judge = (title: string) => judgeReport(pwReport([spec('a', [pass()]), spec(title, [fixme()], 2)]), 0, { phase: 'P2', rowPhases: rows });
    const md = judge('[MD-07] P3: 복합어');
    expect(md.ok).toBe(true);
    expect(md.allowedFixme).toEqual([{ file: 'smoke/a.spec.ts', line: 2, title: '[MD-07] P3: 복합어', ids: ['MD-07'], phases: ['P3'] }]);
    expect(judge('[R-20] P6: 영역 권한').ok).toBe(true);
    expect(judge('BH 행 [BH-x-1]').ok).toBe(true);
    expect(judge('[MD-36] 지금 단계').ok).toBe(false);
    expect(judge('[MD-99] 미배정').ok).toBe(false);
    expect(judge('[MD-07][MD-36] 섞임').ok).toBe(false);
    expect(judge('[MD-07][ZZ-1] 추적표에 없는 행').ok).toBe(false);
  });

  it('[TP101B-08] 단계만 있고 배정(tasks)이 빈 MS 행 fixme 는 허용하지 않는다 — trace-check 미배정 판정과 같다', () => {
    const ms = basis([
      { id: 'MS-a-1', kind: 'MS', phase: 'P2', tasks: [] }, { id: 'MS-b-1', kind: 'MS', phase: 'P2' },
      { id: 'MS-c-1', kind: 'MS', phase: 'P3', tasks: ['T-P3-01'] }, { id: 'MS-d-1', kind: 'MS', phase: 'P0x', tasks: ['T-P2-01'] },
    ]);
    expect([...ms.entries()].filter(([, v]) => !v.problem).map(([k]) => k)).toEqual(['MS-c-1']);
    for (const id of ['MS-a-1', 'MS-b-1', 'MS-d-1']) {
      const v = judgeReport(pwReport([spec('a', [pass()]), spec(`미배정 [${id}]`, [fixme()], 2)]), 0, { phase: 'P1', rowPhases: ms });
      expect(v.ok).toBe(false);
      expect(v.reasons.join(' / ')).toMatch(/건너뜀/);
    }
    expect(judgeReport(pwReport([spec('a', [pass()]), spec('배정 [MS-c-1]', [fixme()], 2)]), 0, { phase: 'P1', rowPhases: ms }).ok).toBe(true);
  });

  it('[TPG6F31-01] 원본 assign.json 이 P2 인데 추적표가 P4(참조 행을 따라 올린 생성 단계)면 P2 관문에서 ci:e2e · test:record 모두 실패', () => {
    // BH-approvals-001 사례 — 원본 화면 항목 P2, 생성된 추적표 P4
    const req = { rows: [{ id: 'BH-approvals-001', kind: 'BH', screen: 'approvals.html', phase: 'P4', tasks: ['T-P2-01', 'P4:위임'] }] };
    const rp = deferralRowPhases({ screens: { 'approvals.html': { phase: 'P2', tasks: ['T-P2-01'] } }, rows: {} }, req, TASKS);
    expect(rp.get('BH-approvals-001')).toEqual({ phase: 'P2', tasks: ['T-P2-01'] });
    const report = pwReport([spec('a', [pass()]), spec('결재 동작 [BH-approvals-001]', [fixme()], 2)]);
    const ci = judgeReport(report, 0, { phase: 'P2', rowPhases: rp });
    expect(ci.ok).toBe(false);
    expect(ci.counts).toMatchObject({ allowedFixme: 0, skipped: 1 });
    expect(playwrightOutcome(report, { phase: 'P2', rowPhases: rp })).toMatchObject({ deferred: 0, skipped: 1 });
    // P1 관문이면 원본 P2 가 뒤 단계 — 두 관문 모두 보류
    expect(judgeReport(report, 0, { phase: 'P1', rowPhases: rp }).ok).toBe(true);
    expect(playwrightOutcome(report, { phase: 'P1', rowPhases: rp })).toMatchObject({ deferred: 1, skipped: 0 });
  });

  it('[TPG6F31-01] fixme 에 skip 등 다른 건너뜀 주석이 섞이면 ci:e2e 도 보류하지 않는다(test:record fixmeSkipped 와 같다)', () => {
    const rp = basis([{ id: 'MS-approvals-1', kind: 'MS', phase: 'P3', tasks: ['T-P3-01'] }]);
    const mixedTest = { ...fixme(), annotations: [{ type: 'fixme' }, { type: 'skip' }] };
    const mixedResult = { ...fixme(), results: [{ status: 'skipped', annotations: [{ type: 'skip' }] }] };
    for (const t of [mixedTest, mixedResult]) {
      const report = pwReport([spec('a', [pass()]), spec('결재함 [MS-approvals-1]', [t], 2)]);
      const v = judgeReport(report, 0, { phase: 'P2', rowPhases: rp });
      expect(v.ok).toBe(false);
      expect(v.counts).toMatchObject({ allowedFixme: 0, skipped: 1 });
      expect(playwrightOutcome(report, { phase: 'P2', rowPhases: rp })).toMatchObject({ deferred: 0, skipped: 1 });
    }
  });

  it('[TPG6F31-01] 두 관문 대조 — 원본 뒤 단계 배정(BH · MD · MS · 묶음 이름)은 양쪽 보류, 원본 무효 · 지금 단계 · 작업 목록 밖은 양쪽 실패', () => {
    const rp = basis([
      { id: 'BH-x-1', kind: 'BH', phase: 'P3', tasks: ['T-P3-01'] }, { id: 'MD-07', kind: 'META', phase: 'P3', tasks: ['P3:용어 자동분석'] },
      { id: 'MS-a-1', kind: 'MS', phase: 'P4', tasks: ['T-P3-01'] }, { id: 'MS-now-1', kind: 'MS', phase: 'P2', tasks: ['T-P2-01'] },
      { id: 'MS-ghost-1', kind: 'MS', phase: 'P3', tasks: ['T-P3-999'] }, { id: 'MS-nosrc-1', kind: 'MS', phase: 'P3', tasks: ['T-P3-01'], src: null },
      { id: 'MS-badsrc-1', kind: 'MS', phase: 'P3', tasks: ['T-P3-01'], src: { phase: 'P3' } },
    ]);
    const cases: [string, boolean][] = [
      ['[BH-x-1]', true], ['[MD-07]', true], ['[MS-a-1]', true], ['[BH-x-1][MS-a-1]', true],
      ['[MS-now-1]', false], ['[MS-ghost-1]', false], ['[MS-nosrc-1]', false], ['[MS-badsrc-1]', false], ['[BH-x-1][MS-now-1]', false], ['태그 없음', false],
    ];
    for (const [title, deferred] of cases) {
      const report = pwReport([spec('a', [pass()]), spec(title, [fixme()], 2)]);
      const ci = judgeReport(report, 0, { phase: 'P2', rowPhases: rp });
      const rec = playwrightOutcome(report, { phase: 'P2', rowPhases: rp });
      expect({ title, ci: ci.ok, rec: rec.deferred === 1 && rec.skipped === 0 }).toEqual({ title, ci: deferred, rec: deferred });
    }
  });

  it('[TPG6F31-01] deferralRowsOf — 원본 assign.json · 추적표 · 작업 목록을 읽어 test:record 와 같은 근거, 하나라도 없으면 빈 표', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'ci-e2e-basis-'));
    try {
      const put = (rel: string, text: string) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      put('docs/impl/01-task-list.md', '| ID | 이름 |\n|---|---|\n| T-P2-01 | 결재 |\n');
      put('docs/impl/trace/requirements.json', JSON.stringify({ rows: [{ id: 'BH-approvals-001', kind: 'BH', screen: 'approvals.html', phase: 'P4', tasks: ['T-P2-01'] }] }));
      expect(deferralRowsOf((p: string) => readFileSync(p, 'utf8'), dir).size).toBe(0); // assign.json 없음
      put('docs/impl/trace/assign.json', JSON.stringify({ screens: { 'approvals.html': { phase: 'P2', tasks: ['T-P2-01'] } }, rows: {} }));
      expect([...deferralRowsOf((p: string) => readFileSync(p, 'utf8'), dir)]).toEqual([['BH-approvals-001', { phase: 'P2', tasks: ['T-P2-01'] }]]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('[TP101B-01] sameProcess: PID · 시작 시각 · 부모가 모두 같을 때만 같은 프로세스 — 못 읽으면 아니다', () => {
    const want = { pid: 902, ppid: 901, start: 102 };
    expect(sameProcess(want, { pid: 902, ppid: 901, start: 102 })).toBe(true);
    expect(sameProcess(want, { pid: 902, ppid: 901, start: 555 })).toBe(false);
    expect(sameProcess(want, { pid: 902, ppid: 4, start: 102 })).toBe(false);
    expect(sameProcess(want, null)).toBe(false);
    expect(sameProcess(null, want)).toBe(false);
  });

  it('[TP101B-01] 서버 정리: 표 기록 뒤 같은 PID 가 다른 시작 시각으로 재사용되면 끄지 않고 보고', async () => {
    const owned = processOwner();
    owned.setRoot(ROOT_PID, [{ pid: ROOT_PID, ppid: 1, start: 100 }, { pid: 902, ppid: ROOT_PID, start: 102 }]);
    const g = fake({ busyBefore: [5634], tableAtKill: [{ pid: 902, ppid: 1, start: 555 }] });
    g.deps.processTable = async () => [{ pid: 902, ppid: ROOT_PID, start: 102 }];
    const r = await cleanupServers(g.deps, [4634, 5634], owned, { tries: 2, delayMs: 0 });
    expect(g.killed).toEqual([]);
    expect(r.left).toEqual([5634]);
    expect(r.foreign).toEqual([{ port: 5634, pid: 902, changed: true }]);
    expect(g.logs.join('\n')).toMatch(/다시 읽은 .*달라 끄지 않는다/);
    // 다시 읽기 실패(이미 끝남 · 못 읽음)도 끄지 않는다
    const h = fake({ busyBefore: [5634], tableAtKill: [] });
    h.deps.processTable = async () => [{ pid: 902, ppid: ROOT_PID, start: 102 }];
    expect((await cleanupServers(h.deps, [4634, 5634], owned, { tries: 2, delayMs: 0 })).foreign).toEqual([{ port: 5634, pid: 902, changed: true }]);
    expect(h.killed).toEqual([]);
  });

  it('[TP101B-04] 주소의 application_name 은 거부(고유 이름을 덮는다) · 서버 이름은 실행 ID + 서버마다 고유', () => {
    expect(urlAppNameProblems({ DATABASE_URL: 'postgres://a:b@h/x?application_name=foo', DATABASE_OWNER_URL: 'postgres://a:b@h/x' })).toHaveLength(1);
    expect(urlAppNameProblems({ DATABASE_URL: 'postgres://a:b@h/x?sslmode=disable&APPLICATION_NAME=foo' })).toHaveLength(1);
    expect(urlAppNameProblems({ DATABASE_URL: 'postgres://a:b@h/x?sslmode=disable', DATABASE_OWNER_URL: 'postgres://a:b@h/x' })).toEqual([]);
    expect(ciServerEnv({ NEODB_CI_RUN: 'r1' }, 'api')).toEqual({ PGAPPNAME: 'r1-api' });
    expect(ciServerEnv({ NEODB_CI_RUN: 'r1' }, 'web')).toEqual({ PGAPPNAME: 'r1-web' });
    expect(ciServerEnv({}, 'api')).toBeUndefined();
  });

  it('TP101B-03: 설정의 필수 프로젝트마다 실행된 시험 > 0 — 하나라도 0건이면 실패', () => {
    const r = pwReport([spec('a', [pass('chromium')])]);
    (r.config as { projects: { name: string }[] }).projects.push({ name: 'firefox' });
    const v = judgeReport(r, 0);
    expect(v.ok).toBe(false);
    expect(v.projects).toEqual({ chromium: 1, firefox: 0 });
    expect(v.reasons.join(' / ')).toMatch(/프로젝트 firefox 에서 실행된 시험 0/);
    expect(judgeReport({ ...pwReport([spec('a', [pass()])]), config: {} }, 0).reasons.join(' / ')).toMatch(/프로젝트 목록/);
  });

  it('DB 준비: worktree 는 e2e:db:reset, 기본 체크아웃은 e2e:db:prepare', () => {
    expect(dbStep(true).script).toBe('e2e:db:reset');
    expect(dbStep(false).script).toBe('e2e:db:prepare');
  });

  it('TP101B-04: .env 두 주소와 자식 환경 두 주소를 각각 검사 — 파일만 다름 · 환경만 다름 모두 거부', () => {
    const gate = mergedEnv(envText('neodb_gate'), {});
    expect(dbTargetProblems({ fileEnv: gate, childEnv: {}, expected: 'neodb_gate' })).toEqual([]);
    // 파일은 neodb, 환경은 neodb_gate — 예전에는 병합 값만 봐서 통과했다
    const gateUrl = (u: string) => `postgres://${u}:x@localhost:55432/neodb_gate`;
    const fileOnly = dbTargetProblems({ fileEnv: mergedEnv(envText('neodb'), {}), childEnv: { DATABASE_URL: gateUrl('neodb_app'), DATABASE_OWNER_URL: gateUrl('neodb_owner') }, expected: 'neodb_gate' });
    expect(fileOnly).toHaveLength(2);
    expect(fileOnly[0]).toMatch(/\.env 의 DATABASE_URL/);
    const envOnly = dbTargetProblems({ fileEnv: gate, childEnv: { DATABASE_OWNER_URL: 'postgres://neodb_owner:x@localhost:55432/neodb' }, expected: 'neodb_gate' });
    expect(envOnly).toEqual([expect.stringMatching(/환경 변수 DATABASE_OWNER_URL/)]);
    expect(dbTargetProblems({ fileEnv: gate, childEnv: {}, expected: null })[0]).toMatch(/worktree-env\.ps1/);
  });

  it('포트: 환경 > .env(CRLF 포함) > 기본값, 숫자가 아니면 던진다', () => {
    expect(checkoutPorts(mergedEnv(envText(), {}))).toEqual({ API_PORT: 4634, WEB_PORT: 5634 });
    expect(checkoutPorts(mergedEnv(envText(), { API_PORT: '4999' }))).toEqual({ API_PORT: 4999, WEB_PORT: 5634 });
    expect(checkoutPorts({})).toEqual({ API_PORT: 4310, WEB_PORT: 5173 });
    expect(() => checkoutPorts({ WEB_PORT: 'abc' })).toThrow(/WEB_PORT/);
  });

  it('TP101B-05: 비밀 값 — 파일 · 프로세스 값 모두, 짧은 값도 뺄 수 없다', () => {
    const file = mergedEnv(envText(), {});
    const vals = secretValues(file, { X_URL: 'postgres://u:p%40ss-word@h/db', SHORT_TOKEN: 'ab', TEST_PASSWORD: 'Env-Secret-8' });
    expect(vals).toEqual(expect.arrayContaining(['Test-Secret-9', 'Env-Secret-8', 'app-pw-1', 'owner-pw-2', 'p%40ss-word', 'p@ss-word', 'ab']));
    expect(maskText('fill Test-Secret-9 then app-pw-1\r\n', vals)).toBe('fill [가림] then [가림]\r\n');
    expect(maskText('password: hunter2', [])).toBe('password: [가림]'); // 낱말 기준 가림(redactSecrets 재사용)
    expect(shortSecretHits({ a: ['x ab y'] }, vals)).toEqual(['ab']);
    expect(shortSecretHits({ a: 'nothing' }, vals)).toEqual([]);
  });

  it('TP101B-06: 구조 보존 가림 — 문자열 값만, 키 · 숫자 · 불리언은 그대로(비밀이 true · 키 이름과 같아도)', () => {
    const quoted = 'a"b\\c-secret';
    const src = { ok: true, status: 'passed', n: 1, out: `x ${quoted} y`, list: ['true', { status: 'passed' }] };
    const m = maskJsonValue(src, [quoted, 'true', 'status', 'passed']);
    expect(m).toEqual({ ok: true, status: '[가림]', n: 1, out: 'x [가림] y', list: ['[가림]', { status: '[가림]' }] });
    expect(src.out).toBe(`x ${quoted} y`); // 원본은 그대로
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

  it('프로세스 표 읽기: Windows(pid ppid 시각) · posix(ps lstart)', () => {
    expect(parseProcessTable('4 0 0\r\n100 4 133000000000000000\r\nbad\r\n', 'win32')).toEqual([{ pid: 4, ppid: 0, start: BigInt(0) }, { pid: 100, ppid: 4, start: BigInt('133000000000000000') }]);
    // [TP101B-01] FILETIME 은 2^53 을 넘는다 — 1 단위(100ns) 차이도 다른 시작 시각
    const [a, b] = parseProcessTable('7 1 134408274835082560\n7 1 134408274835082561\n', 'win32');
    expect(sameProcess(a, b)).toBe(false);
    expect(parseProcessTable('7 1 1.3e17\n', 'win32')).toEqual([]);
    const posix = parseProcessTable('    1     0 Mon Dec  1 10:00:00 2026\n  200     1 Mon Dec  1 10:00:05 2026\n', 'linux');
    expect(posix.map((p: Proc) => [p.pid, p.ppid])).toEqual([[1, 0], [200, 1]]);
    expect(posix[1].start - posix[0].start).toBe(5000);
  });

  it('TP101B-01: 소유 = 이번 자식(PID + 시작 시각)의 자손 — PID 재사용 · 남의 프로세스는 아니다', () => {
    const own = processOwner();
    own.setRoot(10, [{ pid: 10, ppid: 1, start: 100 }, { pid: 11, ppid: 10, start: 101 }, { pid: 20, ppid: 1, start: 50 }]);
    // 자식(10)이 끝난 뒤 11 의 자식 12 가 생김 — 살아 있는 소유 프로세스의 자손이라 소유
    const later = [{ pid: 11, ppid: 10, start: 101 }, { pid: 12, ppid: 11, start: 110 }, { pid: 20, ppid: 1, start: 50 }];
    expect(own.owns(12, later)).toBe(true);
    expect(own.owns(20, later)).toBe(false); // 남의 프로세스
    // PID 11 이 재사용됨(시작 시각 다름) — 소유 아님, 그 자식도 아님
    const reused = [{ pid: 11, ppid: 1, start: 500 }, { pid: 13, ppid: 11, start: 501 }];
    expect(own.owns(11, reused)).toBe(false);
    expect(own.owns(13, reused)).toBe(false);
    // 부모 PID 가 같아도 부모보다 먼저 생긴 프로세스는 자손이 아니다(부모 PID 재사용)
    const own2 = processOwner();
    own2.setRoot(30, [{ pid: 30, ppid: 1, start: 300 }, { pid: 31, ppid: 30, start: 200 }]);
    expect(own2.owns(31, [{ pid: 30, ppid: 1, start: 300 }, { pid: 31, ppid: 30, start: 200 }])).toBe(false);
  });

  it('TP101B-01 서버 정리: 닫히면 그대로 · 소유 프로세스만 끝냄 · 남의 프로세스는 끄지 않고 보고', async () => {
    const own = processOwner();
    const f = fake({});
    expect(await cleanupServers(f.deps, [4634, 5634], own, { tries: 2, delayMs: 0 })).toEqual({ left: [], foreign: [] });
    // 소유한 902 가 포트를 들고 있음
    const g = fake({ busyBefore: [5634], tableAtKill: [{ pid: 902, ppid: ROOT_PID, start: 102 }] });
    const owned = processOwner();
    owned.setRoot(ROOT_PID, [{ pid: ROOT_PID, ppid: 1, start: 100 }, { pid: 902, ppid: ROOT_PID, start: 102 }]);
    g.deps.processTable = async () => [{ pid: 902, ppid: ROOT_PID, start: 102 }];
    expect(await cleanupServers(g.deps, [4634, 5634], owned, { tries: 2, delayMs: 0 })).toEqual({ left: [], foreign: [] });
    expect(g.killed).toEqual([902]);
    // 남의 프로세스(777)가 잡음 — 죽이지 않고 보고
    const h = fake({ busyBefore: [5634], foreignListener: true });
    const r = await cleanupServers(h.deps, [4634, 5634], owned, { tries: 2, delayMs: 0 });
    expect(h.killed).toEqual([]);
    expect(r).toEqual({ left: [5634], foreign: [{ port: 5634, pid: 777 }] });
  });
});

describe('ci:e2e 흐름(가짜 deps)', () => {
  it('worktree: e2e:db:reset → e2e, 결과 3건 통과면 0 · 재사용 0 명시 · 원본은 임시 경로 · 지난 결과 지움 · 실제 접속 DB', async () => {
    const f = fake({});
    expect(await runCiE2e([], f.deps)).toBe(0);
    expect(f.runs.map((r) => r.args.join(' '))).toEqual(['run e2e:db:reset', 'run e2e']);
    const e2e = f.runs[1].env;
    expect(e2e.E2E_REUSE_SERVER).toBe('0'); // TP101B-02: .env 의 1 을 덮는다
    expect(e2e.NEODB_CI_RUN).toBe('neodb-ci-e2e-test'); // TP101B-04: 서버마다 고유 이름의 바탕
    expect(e2e.PLAYWRIGHT_JSON_OUTPUT_FILE?.startsWith(f.tmp)).toBe(true); // TP101B-05: 원본은 임시 경로
    expect(f.removedDirs).toEqual([f.tmp]);
    const out = f.logs.join('\n');
    expect(out).toMatch(/시험 3\(통과 3 · 실패 0 · 예상된 실패 0 · 건너뜀 0 · 허용한 뒤 단계 fixme 0\)/);
    expect(out).toContain(`접속 DB(current_database): DATABASE_URL → ${WT_DB} · DATABASE_OWNER_URL → ${WT_DB}`);
    expect(out).toContain(`서버 접속 DB(/readyz 뒤 pg_stat_activity neodb-ci-e2e-test-api): ${WT_DB}`);
    expect(JSON.parse(f.files.get(f.resultPath) as string).suites).toHaveLength(1);
  });

  it('TP101B-02: .env 에 E2E_REUSE_SERVER=1 이 있어도 자식 환경은 0', async () => {
    const f = fake({ env: `${envText()}E2E_REUSE_SERVER=1\r\n`, procEnv: { PATH: '/bin' } });
    expect(await runCiE2e([], f.deps)).toBe(0);
    expect(f.runs[1].env.E2E_REUSE_SERVER).toBe('0');
  });

  it('결과 파일 없음(러너 종료 0이어도) → 실패 — 지난 결과를 이번 결과로 세지 않는다', async () => {
    const f = fake({ result: null });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.logs.join('\n')).toMatch(/결과 파일이 없거나 읽을 수 없다/);
    expect(f.files.has(f.resultPath)).toBe(false);
  });

  it('0건(suites 빈 결과) → 실패', async () => {
    const f = fake({ result: JSON.stringify(pwReport([])) });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.logs.join('\n')).toMatch(/시험 수 0/);
  });

  it('실패한 시험 → 실패, 소유한 서버는 정리한다', async () => {
    const f = fake({ result: JSON.stringify(pwReport([spec('a', [pass()]), spec('b', [failT()], 2)])), e2eCode: 1, stuckAfter: [4634] });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.killed).toEqual([902]);
    expect(f.logs.join('\n')).toMatch(/Playwright 종료 코드 1 \/ 실패 1/);
  });

  it('러너가 던져도 서버 정리 뒤 실패 — 최종 경로에 원본이 남지 않는다', async () => {
    const f = fake({ e2eThrows: true, stuckAfter: [5634] });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.logs.join('\n')).toMatch(/실행 오류: 러너 시작 실패/);
    expect(f.killed).toEqual([902]);
    expect(f.files.has(f.resultPath)).toBe(false);
    expect(f.removedDirs).toEqual([f.tmp]);
  });

  it('TP101B-01: 실행 중 남의 프로세스가 포트를 잡음 → 끄지 않고 실패로 보고', async () => {
    const f = fake({ stuckAfter: [4634], foreignListener: true });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.killed).toEqual([]);
    expect(f.logs.join('\n')).toMatch(/포트 4634 를 이번 실행이 띄우지 않은 프로세스 777 이 잡고 있다/);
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

  it('TP101B-04 기본 체크아웃: .env 가 neodb 면 DB 준비 전에 거부(환경 변수가 neodb_gate 여도)', async () => {
    const gateUrl = (u: string) => `postgres://${u}:x@localhost:55432/neodb_gate`;
    const f = fake({ worktree: false, env: envText('neodb'), procEnv: { PATH: '/bin', DATABASE_URL: gateUrl('neodb_app'), DATABASE_OWNER_URL: gateUrl('neodb_owner') } });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.runs).toEqual([]);
    expect(f.logs.join('\n')).toMatch(/\.env 의 DATABASE_URL 의 DB 가 neodb_gate 가 아니다/);
  });

  it('TP101B-04 기본 체크아웃: .env 는 neodb_gate 지만 환경 변수가 neodb 면 거부', async () => {
    const f = fake({ worktree: false, env: envText('neodb_gate'), procEnv: { PATH: '/bin', DATABASE_URL: 'postgres://neodb_app:x@localhost:55432/neodb' } });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.runs).toEqual([]);
    expect(f.logs.join('\n')).toMatch(/환경 변수 DATABASE_URL 의 DB 가 neodb_gate 가 아니다/);
  });

  it('TP101B-04: worktree 는 배정 기록의 DB 여야 — .env 가 다른 DB 를 가리키면 거부', async () => {
    const f = fake({ env: envText('neodb_other_wt_aaaaaaaaaaaa') });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.runs).toEqual([]);
    const g = fake({ registry: null });
    expect(await runCiE2e([], g.deps)).toBe(1);
    expect(g.logs.join('\n')).toMatch(/worktree-env\.ps1/);
  });

  it('TP101B-04: 실제 접속 DB(current_database)가 다르면 E2E 전에 실패', async () => {
    const f = fake({ currentDb: { DATABASE_OWNER_URL: 'neodb' } });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.e2eDone()).toBe(false);
    expect(f.logs.join('\n')).toMatch(/DATABASE_OWNER_URL 로 실제 접속한 DB 가 neodb/);
  });

  it('[TP101B-04] /readyz(DB 조회) 뒤에 API 고유 이름(실행 ID-api) 세션을 찾는다 — 공유 이름 · 다른 자식 세션은 세지 않는다', async () => {
    const f = fake({ otherSessionDbs: [WT_DB] });
    expect(await runCiE2e([], f.deps)).toBe(0);
    const i = f.order.findIndex((x) => /^get .*:4634\/readyz 200$/.test(x));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(f.order.slice(i + 1)).toContain('session neodb-ci-e2e-test-api');
    expect(f.order.filter((x) => x.startsWith('session')).every((x) => x === 'session neodb-ci-e2e-test-api')).toBe(true);
  });

  it('[TP101B-04] 늦은 연결: /readyz 가 처음엔 503 — 다음 틱에 확인되면 통과, 끝까지 안 되면 실패(다른 세션만 있어도)', async () => {
    const f = fake({ readyz: [503, 200], ticks: 2 });
    expect(await runCiE2e([], f.deps)).toBe(0);
    const g = fake({ readyz: [503], ticks: 3, otherSessionDbs: [WT_DB] });
    expect(await runCiE2e([], g.deps)).toBe(1);
    expect(g.logs.join('\n')).toMatch(/API 서버\(neodb-ci-e2e-test-api\)의 실제 접속 DB 를 확인하지 못했다/);
  });

  it('[TP101B-04] 이름 덮임: .env · 환경의 주소에 application_name 이 있으면 DB 준비 전에 거부', async () => {
    const f = fake({ env: envText().replace(`/${WT_DB}\r\n`, `/${WT_DB}?application_name=x\r\n`) });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.runs).toEqual([]);
    expect(f.logs.join('\n')).toMatch(/application_name/);
    const g = fake({ procEnv: { PATH: '/bin', DATABASE_URL: `postgres://neodb_app:app-pw-1@localhost:55432/${WT_DB}?application_name=y` } });
    expect(await runCiE2e([], g.deps)).toBe(1);
    expect(g.runs).toEqual([]);
  });

  it('[TP101B-04] 다른 DB: 고유 이름 세션이 다른 DB 에 있으면 실패', async () => {
    const f = fake({ sessionDbs: ['neodb'] });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.logs.join('\n')).toMatch(/기대 DB\(neodb_jake_t_x_0123456789ab\) 밖의 DB neodb 에 접속했다/);
  });

  it('TP101B-04: 서버가 실제로 다른 DB 에 붙었거나(pg_stat_activity) 확인하지 못하면 실패', async () => {
    const f = fake({ sessionDbs: [WT_DB, 'neodb'] });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(f.logs.join('\n')).toMatch(/서버가 .*neodb.* 에 접속했다/);
    const g = fake({ sessionDbs: [] });
    expect(await runCiE2e([], g.deps)).toBe(1);
    expect(g.logs.join('\n')).toMatch(/실제 접속 DB 를 확인하지 못했다/);
  });

  it('기본 체크아웃: neodb_gate 면 e2e:db:prepare → E2E 통과', async () => {
    const f = fake({ worktree: false, env: envText('neodb_gate', '\n') });
    expect(await runCiE2e([], f.deps)).toBe(0);
    expect(f.runs.map((r) => r.args[1])).toEqual(['e2e:db:prepare', 'e2e']);
    expect(f.logs.join('\n')).toContain('DATABASE_URL → neodb_gate');
  });

  it('TP101B-05: 비밀 값(.env · 환경 덮어쓰기 값 둘 다)은 콘솔 · 결과 JSON 에서 가린다', async () => {
    const f = fake({ procEnv: { PATH: '/bin', TEST_PASSWORD: 'Env-Secret-8' }, result: okReport(1, { note: 'typed Test-Secret-9 / Env-Secret-8 into owner-pw-2' }) });
    expect(await runCiE2e([], f.deps)).toBe(0);
    const saved = f.files.get(f.resultPath) as string;
    expect(saved).not.toMatch(/Test-Secret-9|Env-Secret-8|owner-pw-2/);
    expect(JSON.parse(saved).note).toBe('typed [가림] / [가림] into [가림]');
  });

  it('TP101B-05: 짧은 비밀(4자 미만)이 결과에 있으면 가리고 판정 실패로 보고', async () => {
    const f = fake({ env: envText(WT_DB, '\r\n', 'q7'), result: okReport(1, { note: 'typed q7' }) });
    expect(await runCiE2e([], f.deps)).toBe(1);
    expect(JSON.parse(f.files.get(f.resultPath) as string).note).toBe('typed [가림]');
    expect(f.logs.join('\n')).toMatch(/짧은 비밀 값\(2자\)/);
    expect(f.logs.join('\n')).not.toMatch(/q7/);
  });

  it('TP101B-06: 비밀이 true · 키 이름과 같아도 결과를 읽고 판정한다', async () => {
    // 예전: 문자열 전체 치환 뒤 파싱 → "status":"passed" 가 바뀌어 판정이 틀렸다. 이제 원본으로 판정한 뒤 문자열 값만 가린다.
    const f = fake({ env: envText(WT_DB, '\r\n', 'passed') });
    expect(await runCiE2e([], f.deps)).toBe(0);
    const saved = JSON.parse(f.files.get(f.resultPath) as string);
    expect(saved.suites[0].specs[0].tests[0]).toMatchObject({ expectedStatus: '[가림]', results: [{ status: '[가림]' }] });
    const g = fake({ env: envText(WT_DB, '\r\n', 'true'), result: okReport(2) });
    expect(await runCiE2e([], g.deps)).toBe(0);
    expect(JSON.parse(g.files.get(g.resultPath) as string).errors).toEqual([]);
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

  it('TP101B-02 · 04: 이미 있는 환경 변수가 .env 보다 우선(process.loadEnvFile = playwright.config · node --env-file = API 서버)', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'ci-e2e-env-'));
    try {
      const f = path.join(dir, '.env');
      writeFileSync(f, 'E2E_REUSE_SERVER=1\nDATABASE_URL=postgres://a:b@h/neodb\n');
      const env = { ...process.env, E2E_REUSE_SERVER: '0', DATABASE_URL: 'postgres://a:b@h/neodb_gate' };
      const show = 'console.log(process.env.E2E_REUSE_SERVER + " " + process.env.DATABASE_URL)';
      const a = spawnSync(process.execPath, ['-e', `process.loadEnvFile(${JSON.stringify(f)}); ${show}`], { env, encoding: 'utf8' });
      expect(a.stdout.trim()).toBe('0 postgres://a:b@h/neodb_gate');
      const b = spawnSync(process.execPath, [`--env-file-if-exists=${f}`, '-e', show], { env, encoding: 'utf8' });
      expect(b.stdout.trim()).toBe('0 postgres://a:b@h/neodb_gate');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('[TP101B-07] 실제 파일 시스템: playwright-report/ 가 없는 깨끗한 체크아웃에서 첫 게시가 폴더를 만들고 가린 결과를 쓴다', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'ci-e2e-pub-'));
    try {
      const target = path.join(dir, RESULT_FILE);
      expect(existsSync(path.dirname(target))).toBe(false);
      publishResult(nodeCiDeps(dir), target, { suites: [], note: 'pw Top-Secret-7', n: 1 }, ['Top-Secret-7']);
      expect(JSON.parse(readFileSync(target, 'utf8'))).toEqual({ suites: [], note: 'pw [가림]', n: 1 });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('[TP101B-01] 실제 프로세스: 끄기 직전 다시 읽은 시작 시각 · 부모가 기록과 다르면 끄지 않고, 같을 때만 끈다', async () => {
    const d = nodeCiDeps(process.cwd());
    const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', windowsHide: true });
    const exited = new Promise((ok) => c.once('exit', ok));
    try {
      const pid = c.pid as number;
      const e = (await d.processTable()).find((p: Proc) => p.pid === pid) as Proc;
      expect(e).toBeTruthy();
      const later = typeof e.start === 'bigint' ? e.start + BigInt(1) : e.start + 1; // 같은 PID · 1 단위 늦은 시작(재사용)
      const r1 = await d.killIfSame(pid, { ...e, start: later });
      expect(r1.killed).toBe(false);
      expect(r1.now).toEqual(e); // 다시 읽은 실제 값을 돌려준다
      expect((await d.killIfSame(pid, { ...e, ppid: e.ppid + 1 })).killed).toBe(false);
      expect(() => process.kill(pid, 0)).not.toThrow(); // 아직 살아 있다
      expect((await d.killIfSame(pid, e)).killed).toBe(true);
      await exited;
      expect((await d.killIfSame(pid, e)).killed).toBe(false); // 이미 끝남 — 다시 읽기 실패는 끄지 않음
    } finally { c.kill(); }
  }, 60_000);

  it('[TP101B-05] 실제 Playwright 리포터: .env · 환경이 JSON 출력을 최종 경로로 가리켜도 자식 환경은 원본을 임시 경로에만 쓴다', () => {
    const req = createRequire(path.join(process.cwd(), 'package.json'));
    const pwDir = path.dirname(req.resolve('@playwright/test/package.json'));
    const dir = mkdtempSync(path.join(tmpdir(), 'ci-e2e-pw-'));
    try {
      const fwd = (p: string) => p.split(path.sep).join('/');
      const final = path.join(dir, RESULT_FILE);
      const reportersMod = fwd(path.resolve('scripts/playwright-reporters.mjs'));
      writeFileSync(path.join(dir, '.env'), `PLAYWRIGHT_JSON_OUTPUT_FILE=${fwd(final)}\nPLAYWRIGHT_JSON_OUTPUT_DIR=${fwd(path.dirname(final))}\nPLAYWRIGHT_JSON_OUTPUT_NAME=${fwd(final)}\n`);
      // 저장소 설정과 같은 방식 — .env 를 loadEnvFile(있는 값은 덮지 않음) 뒤 실제 playwrightReporters
      writeFileSync(path.join(dir, 'pw.config.js'), [
        "const path = require('node:path');",
        `const { defineConfig } = require(${JSON.stringify(fwd(pwDir))});`,
        `const { playwrightReporters } = require(${JSON.stringify(reportersMod)});`,
        "process.loadEnvFile(path.join(__dirname, '.env'));",
        "module.exports = defineConfig({ testDir: __dirname, testMatch: 'a.spec.js', reporter: playwrightReporters(process.env).filter((r) => r[0] === 'json') });",
      ].join('\n'));
      writeFileSync(path.join(dir, 'a.spec.js'), `const { test, expect } = require(${JSON.stringify(fwd(pwDir))});\ntest('ok', () => { expect(1).toBe(1); });\n`);
      const base: Record<string, string | undefined> = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^VITEST|^NODE_OPTIONS$/i.test(k)));
      base.PLAYWRIGHT_JSON_OUTPUT_FILE = final; // 프로세스 환경도 최종 경로를 가리킨다
      const run = (env: Record<string, string | undefined>) => spawnSync(process.execPath, [path.join(pwDir, 'cli.js'), 'test', '-c', path.join(dir, 'pw.config.js')], { cwd: dir, env, encoding: 'utf8' });
      // 대조: 덮지 않으면 원본이 최종 경로에 바로 게시된다(지적의 재현)
      const ctl = run(base);
      expect(ctl.status, ctl.stderr + ctl.stdout).toBe(0);
      expect(existsSync(final)).toBe(true);
      rmSync(final);
      // 고침: e2eChildEnv 로 만든 자식 환경
      const raw = path.join(dir, 'raw', 'playwright.json');
      const r = run(e2eChildEnv(base, { rawPath: raw, runId: 'r1' }));
      expect(r.status, r.stderr + r.stdout).toBe(0);
      expect(existsSync(final)).toBe(false);
      expect(JSON.parse(readFileSync(raw, 'utf8')).stats.expected).toBe(1);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }, 120_000);

  it('nodeCiDeps: 파일 · git 실행 · 프로세스 표 · 임시 폴더 · 줄 단위 가림 스트림 · 자식 PID · 종료 코드', async () => {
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
      expect(await d.listeners(1)).toEqual([]); // 듣는 프로세스가 없는 포트
      const table = await d.processTable();
      expect(table.some((p: Proc) => p.pid === process.pid && p.start > 0)).toBe(true);
      const t = d.tempDir();
      expect(existsSync(t)).toBe(true);
      d.removeDir(t);
      expect(existsSync(t)).toBe(false);
      const chunks: string[] = [];
      const orig = process.stdout.write.bind(process.stdout);
      process.stdout.write = ((s: string) => { chunks.push(String(s)); return true; }) as typeof process.stdout.write;
      let code: number;
      let child = 0;
      try {
        code = await d.runStream(process.execPath, ['-e', "console.log('pw Top-Secret-7'); process.exit(3)"], { env: process.env, values: ['Top-Secret-7'], onSpawn: (pid: number) => { child = pid; } });
      } finally { process.stdout.write = orig; }
      expect(code).toBe(3);
      expect(child).toBeGreaterThan(0);
      expect(chunks.join('')).toMatch(/pw \[가림\]/);
      expect(chunks.join('')).not.toMatch(/Top-Secret-7/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }, 30_000);
});
