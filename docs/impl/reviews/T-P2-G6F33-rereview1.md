치명 0 · 높음 0 · 중간 1 · 낮음 0  
T-P2-G6F33 재리뷰 1 · `51b3efce` · outcome `succeeded` · 참고 1건

- **TPG6F33-R1-01 고쳐짐** — 재조회 대기 상한을 제품 상수와 독립적인 5초로 복원했습니다. [model-grid-page.test.ts:324](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f33/apps/web/test/model-grid-page.test.ts:324)
- **TPG6F33-R1-02 고쳐짐** — 현재 Allure 호출 경로에서는 DOM을 짧은 문자열로 바꾸고, 일반 경로에서는 노드 자체를 반환합니다. 일반 JSON 출력과 Vitest 실패 메시지를 설정 적용 전후로 비교하는 테스트가 추가됐습니다. [allure-vitest-dom-safe.mjs:23](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f33/scripts/allure-vitest-dom-safe.mjs:23) · [allure-vitest-dom-safe.test.ts:77](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f33/scripts/test/allure-vitest-dom-safe.test.ts:77)
- **TPG6F33-R1-03 고쳐짐** — `onInit`에서 Allure 설정 파일을 찾지 못하면 원인을 담은 예외로 초기화를 중단합니다. 등록 누락을 검증하는 테스트가 추가됐습니다. [allure-vitest-reporter.mjs:24](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f33/scripts/allure-vitest-reporter.mjs:24) · [allure-vitest-dom-safe.test.ts:138](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f33/scripts/test/allure-vitest-dom-safe.test.ts:138)
- **TPG6F33-R1-04 고쳐짐** — 두 테스트 모두 정리 중 예외가 나도 안쪽 `finally`에서 실제 시계를 복원합니다. [model-grid-page.test.ts:352](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f33/apps/web/test/model-grid-page.test.ts:352) · [model-grid-page.test.ts:395](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f33/apps/web/test/model-grid-page.test.ts:395)
- **TPG6F33-R1-05 참고 · 중간** — 스택은 6프레임으로 제한되지만 DOM의 `toJSON` 호출마다 새로 생성됩니다. 따라서 직렬화에서 방문하는 DOM 노드 수에 따라 검사 비용이 늘어납니다. Allure 직렬화 호출 경계에서 한 번 판별하면 이 비용과 스택 문자열 형식에 대한 의존을 줄일 수 있습니다. [allure-vitest-dom-safe.mjs:23](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f33/scripts/allure-vitest-dom-safe.mjs:23)

`8d2ec790..51b3efce`를 정적으로 검토했고 `git diff --check`는 종료 코드 0이었습니다. 테스트는 실행하지 않았습니다.