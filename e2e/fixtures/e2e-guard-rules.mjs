// 관문 실행 막기 규칙(TP113-08 · T-P1-13 수정 3 · 4) — 확인용 강제 실패 변수가 관문 실행에 새어 들지 않게 시작 전에 거부한다.
// 한 곳의 규칙을 두 진입점이 같이 쓴다: playwright.config.ts(./e2e-guard.ts 를 거쳐) · scripts/test-record.mjs(기록을 쓰기 전에 — gate: 'test:record').
// 관문 실행 = CI · ci:e2e(NEODB_CI_RUN — scripts/ci-e2e-lib.mjs) · trace:test(NEODB_ALLURE_RESULTS — scripts/trace-runner.mjs) · test:record,
// 그리고 이 셋을 npm 으로 돌릴 때 자식 프로세스에 물려지는 npm_lifecycle_event. 단위 시험: scripts/test/scenario-db-lock.test.ts

/** 확인용 강제 실패 변수(로컬 확인 실행 전용) */
export const FAIL_VARS = Object.freeze(['NEODB_E2E_FAIL_AT']);
const GATE_SCRIPTS = new Set(['ci:e2e', 'trace:test', 'test:record']);

/** @param {string | undefined} v */
const truthy = (v) => !!v && !/^(0|false|no)$/i.test(v.trim());

/**
 * 관문 실행 표시 — 없으면 null
 * @param {Record<string, string | undefined>} env
 * @returns {string | null}
 */
function gateRun(env) {
  if (truthy(env.CI)) return `CI=${env.CI}`;
  if (env.NEODB_CI_RUN) return 'ci:e2e(NEODB_CI_RUN)';
  if (env.NEODB_ALLURE_RESULTS) return 'trace:test(NEODB_ALLURE_RESULTS)';
  if (env.npm_lifecycle_event && GATE_SCRIPTS.has(env.npm_lifecycle_event)) return `npm run ${env.npm_lifecycle_event}`;
  return null;
}

/**
 * 관문 실행에 확인용 강제 실패 변수가 있으면 거부 이유 목록 — 비면 시작해도 된다.
 * opts.gate 를 주면 환경 표시와 상관없이 그 관문 실행으로 본다(진입점 자체가 관문인 test:record — npm 을 거치지 않은 직접 실행 포함).
 * @param {Record<string, string | undefined>} env
 * @param {{ gate?: string }} [opts]
 * @returns {string[]}
 */
export function gateRunProblems(env, opts = {}) {
  const gate = opts.gate ?? gateRun(env);
  if (!gate) return [];
  return FAIL_VARS.filter((k) => env[k]).map(
    (k) => `${k}=${env[k]} 는 확인용 강제 실패 변수다 — 관문 실행(${gate})에서는 쓸 수 없다. 변수를 지우고 다시 실행한다.`,
  );
}
