// trace:test 전용 Allure 리포터 — allure-vitest 리포터의 결과 폴더를 환경 변수로 받는다(vitest CLI 는 리포터 옵션을 못 넘긴다).
//   NEODB_ALLURE_RESULTS = .trace/runs/<시각>/allure-results  (scripts/trace-test.mjs 가 넣는다)
// 설정 파일(vitest.config.ts)에는 넣지 않는다 — 일반 `npm test` 는 Allure 결과를 만들지 않는다. 기준: docs/impl/03-test-plan.md §6-1
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AllureVitestReporter from 'allure-vitest/reporter';

// 문자열 경로로만 만든다 — jsdom 환경의 전역 URL은 node:url이 받지 않는다
const DOM_SAFE = join(dirname(fileURLToPath(import.meta.url)), 'allure-vitest-dom-safe.mjs');
/** allure-vitest 가 단언을 감싸는 설정 파일(node · browser) */
const ALLURE_SETUP = /[\\/]allure-vitest[\\/]dist[\\/](?:browser[\\/])?setup\.js$/;
const toPath = (f) => (String(f).startsWith('file://') ? fileURLToPath(String(f)) : String(f));

export default class NeodbAllureReporter extends AllureVitestReporter {
  constructor(config = {}) {
    const resultsDir = process.env.NEODB_ALLURE_RESULTS;
    if (!resultsDir) throw new Error('NEODB_ALLURE_RESULTS 가 없다 — 이 리포터는 npm run trace:test 에서만 쓴다');
    super({ ...config, resultsDir });
  }

  // 공개 onInit 이 allure 설정 파일(단언 감싸기)을 등록한 뒤, 그 바로 뒤에 DOM 노드 직렬화를 짧게 만드는 설정 파일을 붙인다 —
  //   실패한 단언 하나가 몇 시간 걸리던 멈춤(T-P2-G6F33 · D-091). 내부 메서드(registerSetupFile)에 기대지 않는다(TPG6F33-03).
  // allure 설정 파일을 찾지 못하면(allure-vitest 가 등록 방식을 바꿈) 조용히 넘어가지 않고 시작 때 멈춘다 — 관문이 원인 모르게 멈추지 않게
  onInit(vitest) {
    super.onInit(vitest);
    for (const project of vitest.projects) {
      const files = project.config.setupFiles;
      const at = files.findIndex((f) => ALLURE_SETUP.test(toPath(f)));
      if (at < 0) {
        throw new Error(
          'allure-vitest 의 onInit 뒤 setupFiles 에 allure 설정 파일(allure-vitest/dist/setup.js)이 없다 — allure-vitest 버전이 바뀌어 ' +
            'DOM 직렬화 보호(scripts/allure-vitest-dom-safe.mjs)를 붙일 수 없다. scripts/allure-vitest-reporter.mjs 를 새 버전에 맞춘다(T-P2-G6F33)',
        );
      }
      if (!files.includes(DOM_SAFE)) files.splice(at + 1, 0, DOM_SAFE);
    }
  }
}
