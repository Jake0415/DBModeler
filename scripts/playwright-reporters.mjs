// Playwright 보고기 목록 — playwright.config.ts 가 쓴다(T-P1-11c, 시험 계획 §6-1). 설정 파일에서 떼어 단위 시험한다(scripts/test/trace-playwright.test.ts).
// - 늘: list + json(출력 = PLAYWRIGHT_JSON_OUTPUT_NAME, 없으면 저장소 제외 경로 playwright-report/playwright.json)
// - NEODB_ALLURE_RESULTS 가 있을 때만(npm run trace:test — scripts/trace-runner.mjs playwrightRun) allure-playwright 를 더하고 결과 폴더를 그 값으로.
//   `npm run e2e` 직접 실행은 Allure 결과를 만들지 않는다. trace 첨부 형식은 trace:test · test:report 가 일반 zip 으로 바꾼다(F-069 — scripts/allure-trace-lib.mjs).
/** @param {Record<string, string | undefined>} env */
export function playwrightReporters(env = process.env) {
  /** @type {Array<[string] | [string, Record<string, unknown>]>} */
  const reporters = [['list'], ['json', { outputFile: env.PLAYWRIGHT_JSON_OUTPUT_NAME || 'playwright-report/playwright.json' }]];
  if (env.NEODB_ALLURE_RESULTS) reporters.push(['allure-playwright', { resultsDir: env.NEODB_ALLURE_RESULTS }]);
  return reporters;
}

/**
 * ci:e2e 실행(NEODB_CI_RUN = 실행 ID)일 때 webServer 마다 줄 고유 DB 접속 이름(TP101B-04) — PGAPPNAME = '<실행 ID>-<서버 이름>'.
 * ci:e2e 가 /readyz 뒤 pg_stat_activity 에서 이 이름의 세션 DB 를 확인한다. ci:e2e 밖이면 undefined(설정 그대로).
 * @param {Record<string, string | undefined>} env @param {string} name
 */
export function ciServerEnv(env, name) {
  return env.NEODB_CI_RUN ? { PGAPPNAME: `${env.NEODB_CI_RUN}-${name}` } : undefined;
}
