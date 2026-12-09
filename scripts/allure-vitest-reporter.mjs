// trace:test 전용 Allure 리포터 — allure-vitest 리포터의 결과 폴더를 환경 변수로 받는다(vitest CLI 는 리포터 옵션을 못 넘긴다).
//   NEODB_ALLURE_RESULTS = .trace/runs/<시각>/allure-results  (scripts/trace-test.mjs 가 넣는다)
// 설정 파일(vitest.config.ts)에는 넣지 않는다 — 일반 `npm test` 는 Allure 결과를 만들지 않는다. 기준: docs/impl/03-test-plan.md §6-1
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AllureVitestReporter from 'allure-vitest/reporter';

// 문자열 경로로만 만든다 — jsdom 환경의 전역 URL은 node:url이 받지 않는다
const DOM_SAFE = join(dirname(fileURLToPath(import.meta.url)), 'allure-vitest-dom-safe.mjs');

export default class NeodbAllureReporter extends AllureVitestReporter {
  constructor(config = {}) {
    const resultsDir = process.env.NEODB_ALLURE_RESULTS;
    if (!resultsDir) throw new Error('NEODB_ALLURE_RESULTS 가 없다 — 이 리포터는 npm run trace:test 에서만 쓴다');
    super({ ...config, resultsDir });
  }

  // allure 설정 파일(단언 감싸기) 뒤에 DOM 노드 직렬화를 짧게 만드는 설정 파일을 붙인다 — 실패한 단언 하나가 몇 시간 걸리던 멈춤(T-P2-G6F33 · D-091)
  registerSetupFile(vitest) {
    super.registerSetupFile(vitest);
    for (const project of vitest.projects) {
      if (!project.config.setupFiles.includes(DOM_SAFE)) project.config.setupFiles.push(DOM_SAFE);
    }
  }
}
