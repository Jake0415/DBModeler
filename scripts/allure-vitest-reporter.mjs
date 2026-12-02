// trace:test 전용 Allure 리포터 — allure-vitest 리포터의 결과 폴더를 환경 변수로 받는다(vitest CLI 는 리포터 옵션을 못 넘긴다).
//   NEODB_ALLURE_RESULTS = .trace/runs/<시각>/allure-results  (scripts/trace-test.mjs 가 넣는다)
// 설정 파일(vitest.config.ts)에는 넣지 않는다 — 일반 `npm test` 는 Allure 결과를 만들지 않는다. 기준: docs/impl/03-test-plan.md §6-1
import AllureVitestReporter from 'allure-vitest/reporter';

export default class NeodbAllureReporter extends AllureVitestReporter {
  constructor(config = {}) {
    const resultsDir = process.env.NEODB_ALLURE_RESULTS;
    if (!resultsDir) throw new Error('NEODB_ALLURE_RESULTS 가 없다 — 이 리포터는 npm run trace:test 에서만 쓴다');
    super({ ...config, resultsDir });
  }
}
