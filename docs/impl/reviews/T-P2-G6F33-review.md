치명 0 · 높음 1 · 중간 2 · 낮음 1
outcome `failed`

[TPG6F33-01] 높음 · [model-grid-page.test.ts:330](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f33/apps/web/test/model-grid-page.test.ts:330)  
문제 — 재조회 횟수와 최종 판정 단언은 유지됐지만, 기존 5초 대기 상한이 제품 상수의 두 배로 바뀌었습니다. 현재는 6초이며, 재조회 간격이 5.5초로 늘어나면 상한도 11초로 늘어 이전 시험이 잡던 지연을 허용합니다.  
근거 — 기존 diff의 `timeout: 5000`과 T-P2-G6F33 지시서의 단언 강도 유지 조건.  
제안 — 가짜 시계를 유지하면서 기존 5초 상한을 제품 상수와 독립적으로 적용합니다.

[TPG6F33-02] 중간 · [allure-vitest-dom-safe.mjs:19](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f33/scripts/allure-vitest-dom-safe.mjs:19)  
문제 — 리포터가 붙은 시험에서 `JSON.stringify(document.createElement('div'))`가 `'{}'`에서 `'"<div>"'`로 바뀝니다. Vitest의 DOM `toEqual`은 `isEqualNode`를 사용하지만, `document`처럼 DOM 출력 플러그인이 처리하지 않는 값의 실패 진단에는 `toJSON`이 적용될 수 있습니다.  
근거 — D-091 덧붙임 4와 Vitest의 `equals` 및 오류 포매터. 새 시험의 `Object.keys` 검사는 이 영향을 확인하지 않습니다.  
제안 — Allure 직렬화에만 변환을 적용하고, 일반 JSON 출력과 Vitest 실패 진단이 유지되는지 확인합니다.

[TPG6F33-03] 중간 · [allure-vitest-reporter.mjs:19](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f33/scripts/allure-vitest-reporter.mjs:19)  
문제 — 고정 버전 3.15.0의 `onInit`은 비공개 `registerSetupFile`을 호출합니다. 후속 버전이 메서드를 남겨 둔 채 호출 경로를 바꾸면 DOM 설정이 조용히 빠지고, 메서드를 직접 호출하는 회귀 시험은 계속 통과할 수 있습니다.  
근거 — `allure-vitest/dist/reporter.d.ts:15`와 `scripts/test/allure-vitest-dom-safe.test.ts:60`.  
제안 — 공개 `onInit` 경로에서 설정 파일이 등록되는지 검증하고, 등록 실패 시 원인을 표시합니다.

[TPG6F33-04] 낮음 · [model-grid-page.test.ts:344](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f33/apps/web/test/model-grid-page.test.ts:344)  
문제 및 근거 — `cleanup()`이 예외를 던지거나 `runOnlyPendingTimersAsync()`가 거부되면 `finally` 안에서도 `vi.useRealTimers()`에 도달하지 않습니다.  
제안 — 실제 시계 복원을 안쪽 `finally`로 보장합니다.

검증 범위는 `8d2ec790`까지의 diff와 관련 소스입니다. 시험은 실행하지 않았습니다.