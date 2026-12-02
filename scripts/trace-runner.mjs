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
import { join } from 'node:path';
import { INTEGRATION_TASK_FILE, TASK_FILE } from './vitest-task-reporter.mjs';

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

const codeProblem = (name, code) => {
  if (code === 0) return null;
  if (code === -1) return `${name} 실행 실패(종료 코드 -1)`;
  if (code === null || code === undefined) return `${name} 종료 코드 ${code}(신호로 끝남)`;
  return `${name} 종료 코드 ${code}`;
};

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
