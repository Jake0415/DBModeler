// 시나리오 DB 초기화 잠금 · 관문 실행 막기 단위 시험(TP113-06 · TP113-08 · T-P1-13c)
// - e2e/fixtures/db-lock.ts: 잠금 키(DB 이름별 고정) · 관리 DB 주소 — 실제 Postgres 잠금 동작은 e2e/fixtures/db-lock.spec.ts(E2E — DB가 있는 실행)
// - e2e/fixtures/e2e-guard.ts(규칙 e2e-guard-rules.mjs — scripts/test-record.mjs 도 같이 씀): 확인용 강제 실패 변수가 관문 실행(CI · ci:e2e · trace:test · test:record)에 들어오면 시작 전에 거부
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { adminUrl, lockKey, PARALLEL_RESET } from '../../e2e/fixtures/db-lock';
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

describe('[TP113-08] test:record 진입점도 확인용 강제 실패 변수가 있으면 기록을 쓰기 전에 거부', () => {
  const ROOT = join(__dirname, '../..');
  const OUT = join(ROOT, 'docs', 'impl', 'test-runs');
  const listOut = () => (existsSync(OUT) ? readdirSync(OUT).sort() : []);
  const readme = () => (existsSync(join(OUT, 'README.md')) ? readFileSync(join(OUT, 'README.md'), 'utf8') : null);
  // npm 을 거치지 않은 직접 실행(npm_lifecycle_event 없음)도 막는다 — 부모 환경의 관문 표시는 지운다
  const env = (extra: Record<string, string>) => {
    const e: NodeJS.ProcessEnv = { ...process.env, ...extra };
    for (const k of ['CI', 'NEODB_CI_RUN', 'NEODB_ALLURE_RESULTS', 'npm_lifecycle_event']) delete e[k];
    return { ...e, ...extra };
  };
  const before = { files: [] as string[], readme: null as string | null };
  beforeEach(() => {
    before.files = listOut();
    before.readme = readme();
  });
  afterEach(() => {
    // 안전망: 거부되지 않아 기록이 생겼으면 지우고 목록을 되돌린다(시험은 이미 실패로 보고된다)
    for (const f of listOut().filter((f) => !before.files.includes(f))) rmSync(join(OUT, f));
    if (before.readme !== null && readme() !== before.readme) writeFileSync(join(OUT, 'README.md'), before.readme);
  });
  it.each([
    ['기록(--task)', ['--task', 'TP113-08-guard', '--gate', 'G1', '--round', '1']],
    ['목록(--index)', ['--index']],
  ])('[TP113-08] %s — NEODB_E2E_FAIL_AT 가 있으면 종료 1 · e2e-guard 와 같은 문구 · 아무 파일도 쓰지 않는다', (_name, argv) => {
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'test-record.mjs'), ...argv], {
      cwd: ROOT,
      env: env({ NEODB_E2E_FAIL_AT: 's13:역할을 빼고' }),
      encoding: 'utf8',
    });
    expect(r.status, r.stdout + r.stderr).toBe(1);
    expect(r.stderr).toMatch(/NEODB_E2E_FAIL_AT=s13:역할을 빼고 는 확인용 강제 실패 변수다 — 관문 실행\(test:record\)에서는 쓸 수 없다/);
    expect(r.stdout).not.toMatch(/요약 만듦|목록 다시 만듦/);
    expect(listOut()).toEqual(before.files);
    expect(readme()).toBe(before.readme);
  });
});
