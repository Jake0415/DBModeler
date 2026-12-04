// 러너 결과 판정 — trace:test(실행 직후) · trace:check end 관문(최근 실행 meta)이 함께 쓴다.
// 기준: docs/impl/03-test-plan.md §0-8(러너 결과를 직접 본다) · §2 G6 ⑤
//
// meta.json 필드(trace-test.mjs 가 쓴다):
//   runners       { vitest: 종료 코드, integration: 종료 코드, playwright?: 종료 코드 } — -1 = 러너를 띄우지 못함, null = 신호로 끝남
//   runnerResults { vitest: 결과 파일 있음?, integration: …, playwright?: … }   — runners 와 같은 키
//   runnersOk     runnerVerdict(runners, runnerResults).ok
//   runFacts      { vitest: 실행 사실 기록 있음?, integration: … } — runFactFileProblems 가 판정
// 필수 러너: vitest(단위 — vitest.config.ts) · integration(통합 — vitest.integration.config.ts, Testcontainers · Docker 필요, T-P1-F083).
//   통합 러너를 돌리지 않은 실행(예전 meta 포함)은 실패다 — 실행하지 않은 시험은 통과가 아니다(시험 계획 §0-2 · G6 ②).
// Playwright 는 설정 파일이 있을 때만 돈다 — 키가 없으면 판정하지 않는다(실패 아님).
// test:record 는 실행 사실 기록의 **내용**까지 본다(runFactContentProblems — T-P1-F083 수정 1 [TPF083-01]): 시험 0건 · 건너뜀 · todo · 실행 안 함 = 실패.
import { join } from 'node:path';
import { taskStatus } from './trace-lib.mjs';
import { INTEGRATION_TASK_FILE, parseTaskFile, TASK_FILE } from './vitest-task-reporter.mjs';

export const REQUIRED_RUNNERS = ['vitest', 'integration'];
const REQUIRED = REQUIRED_RUNNERS;
/** 러너 → 실행 사실 기록 파일 이름(.trace/runs/<시각>/ 안) — 단위와 통합은 따로 남긴다(파일이 섞이지 않게) */
export const RUN_FACT_FILES = { vitest: TASK_FILE, integration: INTEGRATION_TASK_FILE };

/**
 * 통합 러너 명령(npx 뒤 인자) — dir = 이번 실행 폴더. 결과 JSON 은 integration.json.
 * CLI 의 --reporter 는 설정 파일의 reporters 를 대신하므로 판정 리포터(integration-verdict — 건너뜀 · todo · 실행 안 함 · 시험 0건 = 종료 코드 1)를
 * 여기서 다시 붙인다. 실행 사실(vitest-task-reporter) · Allure 원본은 환경 변수로 받은 경로에 쓴다(trace-test.mjs).
 */
export function integrationRunArgs(dir) {
  return ['vitest', 'run', '-c', 'vitest.integration.config.ts', '--includeTaskLocation',
    '--reporter=default', '--reporter=./scripts/integration-verdict.mjs',
    '--reporter=json', `--outputFile.json=${join(dir, 'integration.json')}`,
    '--reporter=./scripts/allure-vitest-reporter.mjs', '--reporter=./scripts/vitest-task-reporter.mjs'];
}

/**
 * 러너를 띄웠는데(종료 코드 ≠ -1) 실행 사실 기록이 없으면 끝 관문이 예상된 실패 · 건너뜀을 판정할 수 없다 → 문제 목록.
 * 돌리지 않은 러너 · 띄우지 못한 러너(-1)는 runnerVerdict 가 따로 실패시킨다(이유를 겹쳐 쓰지 않는다).
 * @param {Record<string, number|null>} runners
 * @param {Record<string, boolean>} present 러너 → 실행 사실 기록 파일 있음
 * @returns {string[]}
 */
export function runFactFileProblems(runners, present) {
  return Object.entries(RUN_FACT_FILES)
    .filter(([k]) => k in runners && runners[k] !== -1 && present?.[k] !== true)
    .map(([k, f]) => `${k} 실행 사실 기록 없음(${f})`);
}

const NOT_PASSED_LABEL = { skipped: '건너뜀', todo: 'todo', 'expected-fail': '예상된 실패' };
/**
 * 필수 러너(vitest · integration) 실행 사실 기록의 내용 판정 — test:record 가 요약 판정에 쓴다(T-P1-F083 수정 1 [TPF083-01]).
 * 규칙은 trace:test · trace:check 와 같다: 기록 없음(runFactFileProblems 와 같은 문구) · 읽을 수 없음 · 시험 0건 ·
 * 통과하지 않은 시험(trace-lib taskStatus — 건너뜀 · todo · 실행 안 함 · 예상된 실패) → 문제(시험 계획 §0-2).
 * 실패 시험은 결과 JSON 에서 '실패 시험 n' 으로 세므로 여기서 다시 적지 않는다.
 * 돌리지 않은 러너 · 띄우지 못한 러너(-1)는 runnerVerdict 가 따로 실패시킨다(이유를 겹쳐 쓰지 않는다).
 * @param {Record<string, number|null>} runners 러너 이름 → 종료 코드(meta.runners)
 * @param {Record<string, string|null|undefined>} [facts] 러너 → 실행 사실 기록 파일 글(없으면 null · undefined)
 * @returns {string[]}
 */
export function runFactContentProblems(runners, facts) {
  const ran = runners ?? {};
  const present = Object.fromEntries(Object.keys(RUN_FACT_FILES).map((k) => [k, facts?.[k] != null]));
  const problems = runFactFileProblems(ran, present);
  for (const [k, file] of Object.entries(RUN_FACT_FILES)) {
    if (!(k in ran) || ran[k] === -1 || !present[k]) continue;
    const { tasks, problem } = parseTaskFile(facts[k]);
    if (!tasks) {
      problems.push(`${k} 실행 사실 기록(${file})을 판정할 수 없다 — ${problem}`);
      continue;
    }
    if (tasks.tests.length === 0) {
      problems.push(`${k} 실행한 시험이 0건이다(${file})`);
      continue;
    }
    const count = new Map();
    for (const t of tasks.tests) {
      const st = taskStatus(t);
      if (st !== null && st !== 'failed') count.set(st, (count.get(st) ?? 0) + 1);
    }
    const order = ['skipped', 'todo', ...[...count.keys()].filter((s) => !(s in NOT_PASSED_LABEL)).sort(), 'expected-fail'];
    const parts = order.filter((s) => count.has(s)).map((s) => `${NOT_PASSED_LABEL[s] ?? `실행 안 함(${s})`} ${count.get(s)}`);
    if (parts.length) problems.push(`${k} 통과하지 않은 시험 — ${parts.join(' · ')}(${file} — 시험 계획 §0-2)`);
  }
  return problems;
}

const codeProblem = (name, code) => {
  if (code === 0) return null;
  if (code === -1) return `${name} 실행 실패(종료 코드 -1)`;
  if (code === null || code === undefined) return `${name} 종료 코드 ${code}(신호로 끝남)`;
  return `${name} 종료 코드 ${code}`;
};

/**
 * Playwright 러너 명령(npx 뒤 인자) · 환경 — dir = 이번 실행 폴더(T-P1-11c).
 * - --forbid-only: 설정(forbidOnly: true)과 별개로 명령에서도 `.only` 를 거부한다(F-078 — .only 가 다른 시험을 빼면 거짓 통과).
 * - 보고기는 설정(playwright.config.ts → scripts/playwright-reporters.mjs)이 정한다 — --reporter 로 덮으면 Allure 보고기가 빠진다.
 *   결과 JSON 은 PLAYWRIGHT_JSON_OUTPUT_NAME(실행 폴더 playwright.json), Allure 원본은 NEODB_ALLURE_RESULTS(단위 · 통합과 같은 allure-results).
 * @param {string} dir
 * @param {Record<string, string | undefined>} env 부모 환경(그대로 물려준다)
 */
export function playwrightRun(dir, env) {
  return {
    args: ['playwright', 'test', '--forbid-only'],
    env: { ...env, PLAYWRIGHT_JSON_OUTPUT_NAME: join(dir, 'playwright.json'), NEODB_ALLURE_RESULTS: join(dir, 'allure-results') },
  };
}

/**
 * 러너별 종료 코드와 결과 파일 유무로 전체 판정을 낸다.
 * @param {Record<string, number|null>} runners 러너 이름 → 종료 코드
 * @param {Record<string, boolean>} [results] 러너 이름 → 결과 파일 있음. 없으면(예전 meta) 결과 파일은 판정하지 않는다.
 * @returns {{ ok: boolean, problems: string[] }} problems = 한국어 이유(러너 이름 · 종료 코드)
 */
export function runnerVerdict(runners, results) {
  const problems = REQUIRED.filter((k) => !(k in runners)).map((k) => `${k} 실행 기록 없음`);
  for (const [name, code] of Object.entries(runners)) {
    const p = codeProblem(name, code);
    if (p) problems.push(p);
    // -1(띄우지 못함)이면 결과 파일이 없는 것이 당연하다 — 이유를 겹쳐 쓰지 않는다
    if (results && results[name] !== true && code !== -1) problems.push(`${name} 결과 파일 없음`);
  }
  return { ok: problems.length === 0, problems };
}

/**
 * trace:check end 관문 — 최근 실행 meta 의 러너 판정 문제 목록(없으면 []).
 * 예전 meta(runnersOk · runnerResults 없음)는 runners 값만으로 판정한다.
 * @param {{ runners?: Record<string, number|null>, runnerResults?: Record<string, boolean>, runnersOk?: boolean }} meta
 * @returns {string[]}
 */
export function metaRunnerProblems(meta) {
  const runners = meta?.runners;
  if (!runners || typeof runners !== 'object') return ['최근 실행에 러너 종료 코드 기록(runners)이 없다'];
  const problems = runnerVerdict(runners, meta.runnerResults).problems.map((p) => `러너 실패 — ${p}`);
  if (meta.runnersOk === false && problems.length === 0) problems.push('최근 실행의 러너 판정이 실패(runnersOk = false)');
  return problems;
}
