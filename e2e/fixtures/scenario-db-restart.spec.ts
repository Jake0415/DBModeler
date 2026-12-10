// 시나리오 DB fixture — 작업 프로세스 재시작 · 훅 시간 초과 뒤 연쇄 실패 막기(T-P2-G6F40 · F-803)
// 안쪽 Playwright 실행(./restart-probe/probe.config.ts · restart.probe.ts)을 자식으로 돌려 결과(JSON 보고)와 가짜 초기화 기록을 본다.
// - 가짜 초기화(node 대기)라 실제 worktree DB 는 건드리지 않는다. 잠금은 실제 Postgres advisory lock — 시험마다 새 DB 이름 키(‘<DB>__restart_<임의>’).
// - 시험 시간 제한을 초기화보다 짧게 둔다: 고치기 전 fixture 는 훅이 그 제한을 따라 초기화 도중 시간 초과됐다(G6F34 — 실제 초기화 18 ~ 40초 > 기본 30초).
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { LOCK_LOST } from './db-lock';
import { databaseUrl, dbName } from './scenario-db';

const CLI = join(dirname(require.resolve('@playwright/test/package.json')), 'cli.js');
const CONFIG = join(__dirname, 'restart-probe', 'probe.config.ts');
/** 바깥 실행의 출력 폴더(저장소 test-results — 실패 첨부 · collab RPC 비밀 파일) — 안쪽 실행이 비우면 안 된다(TPG6F40-02) */
const OUTER_RESULTS = resolve(__dirname, '..', '..', 'test-results');

interface ProbeResult { title: string; status: string; errors: string[] }
interface Probe { results: ProbeResult[]; topErrors: string[]; log: string[]; code: number | null; state: string; outerKept: boolean }

/** 안쪽 실행 한 번 — 시험별 상태 · 오류, 전체 오류, 가짜 초기화 · 시험 기록, 가짜 DB 상태, 바깥 출력 폴더 표식이 남았는지 */
function runProbe(env: Record<string, string>): Probe {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-restart-probe-'));
  // 바깥 출력 폴더에 표식 파일 — 안쪽 실행 뒤에도 남아 있어야 한다(TPG6F40-02)
  mkdirSync(OUTER_RESULTS, { recursive: true });
  const marker = join(OUTER_RESULTS, `.restart-probe-marker-${randomUUID().slice(0, 8)}`);
  writeFileSync(marker, 'outer');
  try {
    const log = join(dir, 'probe.log');
    const out = join(dir, 'report.json');
    const state = join(dir, 'state');
    const r = spawnSync(process.execPath, [CLI, 'test', '-c', CONFIG], {
      env: {
        ...process.env,
        // 바깥 실행의 강제 실패 · 보고 설정이 안쪽에 새지 않게
        NEODB_E2E_FAIL_AT: '',
        PLAYWRIGHT_JSON_OUTPUT_NAME: out,
        PROBE_OUT_DIR: dir,
        PROBE_LOG: log,
        PROBE_STATE: state,
        PROBE_DB: `${dbName(databaseUrl())}__restart_${randomUUID().slice(0, 8)}`,
        ...env,
      },
      encoding: 'utf8',
      timeout: 90_000,
      windowsHide: true,
    });
    if (!existsSync(out)) throw new Error(`안쪽 실행 보고가 없다(종료 코드 ${r.status}) — ${(r.stderr || r.stdout || '').slice(0, 2000)}`);
    const report = JSON.parse(readFileSync(out, 'utf8'));
    const results: ProbeResult[] = [];
    const walk = (s: { specs?: unknown[]; suites?: unknown[] }) => {
      for (const sp of (s.specs ?? []) as { title: string; tests: { results: { status: string; errors?: { message?: string }[] }[] }[] }[]) {
        const rs = sp.tests.flatMap((t) => t.results);
        results.push({ title: sp.title, status: rs.length ? rs[rs.length - 1].status : 'notrun', errors: rs.flatMap((x) => (x.errors ?? []).map((e) => e.message ?? '')) });
      }
      for (const child of (s.suites ?? []) as never[]) walk(child);
    };
    for (const s of report.suites ?? []) walk(s);
    const topErrors = ((report.errors ?? []) as { message?: string }[]).map((e) => e.message ?? '');
    return {
      results,
      topErrors,
      log: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [],
      code: r.status,
      state: existsSync(state) ? readFileSync(state, 'utf8').trim() : '',
      outerKept: existsSync(marker),
    };
  } finally {
    // 이 시험이 만든 임시 폴더 · 표식만 지운다
    rmSync(dir, { recursive: true, force: true });
    rmSync(marker, { force: true });
  }
}

const count = (log: string[], head: string) => log.filter((l) => l.startsWith(head)).length;
const pidOf = (log: string[], n: number) => log.find((l) => l.startsWith(`test ${n} `))?.split(' pid ')[1];

test.describe.configure({ timeout: 120_000 });

test('[F-803][G6F40] 앞 시험이 실패해 작업 프로세스가 다시 떠도, 다시 뜬 프로세스가 잠금 · 초기화를 끝낸 뒤 나머지 시험이 돈다(시험 시간 제한보다 오래 걸리는 초기화)', async () => {
  const p = runProbe({ PROBE_TEST_TIMEOUT_MS: '2000', PROBE_RESET_MS: '2500', NEODB_E2E_FAIL_AT: 'restart.probe:probe 1' });
  const st = Object.fromEntries(p.results.map((r) => [r.title, r.status]));
  const errs = [...p.topErrors, ...p.results.flatMap((r) => r.errors)].join('\n');
  expect(st, `시험별 결과 — 오류: ${errs.slice(0, 1500)}`).toEqual({ 'probe 1': 'failed', 'probe 2': 'passed', 'probe 3': 'passed' });
  expect(errs).toContain('확인용 강제 실패');
  expect(errs).not.toContain(LOCK_LOST);
  expect(errs).not.toMatch(/hook timeout/i);
  // 실패 뒤 새 작업 프로세스에서 이어 돌았다(재시작 상황을 실제로 만들었는지)
  expect(pidOf(p.log, 2)).toBeTruthy();
  expect(pidOf(p.log, 2)).not.toBe(pidOf(p.log, 1));
  // 시작 초기화 · 종료 정리 × 두 프로세스 — 모두 끝까지 돌았다(도중에 끊긴 초기화 없음)
  expect(count(p.log, 'reset-start')).toBe(4);
  expect(count(p.log, 'reset-end')).toBe(4);
  expect(p.state).toBe('seed');
  expect(p.outerKept, '안쪽 실행이 바깥 test-results 를 비우지 않는다(TPG6F40-02)').toBe(true);
});

test('[F-803][G6F40] 초기화가 훅 시간 제한을 넘겨 시작이 실패해도, 종료 정리는 실행 중인 초기화가 끝날 때까지 잠금을 쥔다(도중에 끊어 DB 를 반쯤 지운 채 두지 않는다 · 잠금 유실 없음)', async () => {
  // 초기화(2초) > 시작 훅 제한(1.5초) — 종료 정리 제한(시작의 3배)은 남은 시작 초기화 + 되돌림 초기화를 담는다
  const p = runProbe({ PROBE_TEST_TIMEOUT_MS: '2000', PROBE_RESET_MS: '2000', PROBE_HOOK_TIMEOUT_MS: '1500' });
  const errs = [...p.topErrors, ...p.results.flatMap((r) => r.errors)].join('\n');
  // 시작 실패는 그대로 실패로 보고한다(판정을 약하게 하지 않는다)
  expect(errs).toMatch(/beforeAll.*timeout|timeout.*beforeAll/i);
  expect(p.results.some((r) => r.status === 'passed'), '시작이 실패한 파일의 시험은 돌지 않는다').toBe(false);
  expect(errs).not.toContain(LOCK_LOST);
  // 시작 초기화는 끝까지 돌았다 — 종료 정리가 잠금을 풀며 끊지 않았다
  expect(count(p.log, 'reset-start')).toBeGreaterThanOrEqual(1);
  expect(count(p.log, 'reset-end')).toBe(count(p.log, 'reset-start'));
  expect(p.state).toBe('seed');
  expect(p.outerKept, '안쪽 실행이 바깥 test-results 를 비우지 않는다(TPG6F40-02)').toBe(true);
});

/** 마지막 초기화 끝(reset-end) 뒤의 기록 — 잠금을 풀기 전 지문 확인이 그 뒤에 있어야 한다 */
const afterLastReset = (log: string[]) => log.slice(log.map((l) => l.split(' ')[0]).lastIndexOf('reset-end') + 1);

test('[F-803][G6F40 수정 1 · TPG6F40-01] 시드 초기화가 성공한 뒤 다른 준비 훅(beforeAll)이 DB 를 바꾸고 실패해도, 종료 정리는 시드로 되돌리고 지문을 확인한 뒤 잠금을 푼다(시험 본문은 돌지 않음)', async () => {
  const p = runProbe({ PROBE_TEST_TIMEOUT_MS: '2000', PROBE_RESET_MS: '300', PROBE_DIRTY_BEFOREALL: '1' });
  const errs = [...p.topErrors, ...p.results.flatMap((r) => r.errors)].join('\n');
  expect(errs).toContain('준비 훅 강제 실패');
  expect(p.results.some((r) => r.status === 'passed'), '준비 훅이 실패한 파일의 시험은 돌지 않는다').toBe(false);
  expect(errs).not.toContain('지문이 다르다');
  expect(errs).not.toContain(LOCK_LOST);
  // 바뀐 DB(‘dirty’) 뒤에 되돌림 초기화가 있고, 그 뒤 지문을 읽어 확인했다 — 다음 파일은 시드에서 시작한다
  const dirtyAt = p.log.findIndex((l) => l.startsWith('dirty'));
  expect(dirtyAt, `기록: ${p.log.join(' / ')}`).toBeGreaterThanOrEqual(0);
  expect(p.log.slice(dirtyAt).some((l) => l.startsWith('reset-end'))).toBe(true);
  expect(afterLastReset(p.log)).toContain('read db seed');
  expect(p.state).toBe('seed');
  expect(p.outerKept).toBe(true);
});

test('[F-803][G6F40 수정 1 · TPG6F40-01] 시작 초기화가 도중에 끊겨(DB 지워짐) 실패하면, 종료 정리는 다시 만든 뒤 TEMPLATE 지문과 비교하고 나서 잠금을 푼다', async () => {
  const p = runProbe({ PROBE_TEST_TIMEOUT_MS: '2000', PROBE_RESET_MS: '300', PROBE_RESET_FAIL_ONCE: '1' });
  const errs = [...p.topErrors, ...p.results.flatMap((r) => r.errors)].join('\n');
  expect(errs).toContain('시나리오 DB 초기화 실패');
  expect(p.results.some((r) => r.status === 'passed')).toBe(false);
  expect(errs).not.toContain('지문이 다르다');
  expect(count(p.log, 'reset-fail'), `기록: ${p.log.join(' / ')}`).toBe(1);
  expect(count(p.log, 'reset-end')).toBe(1);
  const tail = afterLastReset(p.log);
  expect(tail).toContain('read tpl seed');
  expect(tail).toContain('read db seed');
  expect(p.state).toBe('seed');
  expect(p.outerKept).toBe(true);
});
