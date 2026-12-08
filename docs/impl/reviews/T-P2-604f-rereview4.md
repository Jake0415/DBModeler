치명 0 · 높음 0 · 중간 1 · 낮음 0

**T-P2-604f 재리뷰 4 · `941a306...f5fbf1b` · outcome `succeeded`**

- **TP2604f-R3-01 · 고침.** 공유 표식의 조회·시각 비교·조건부 삭제가 같은 IndexedDB `readwrite` 트랜잭션에서 실행됩니다. 회귀 테스트는 두 탭의 트랜잭션 순서를 양쪽으로 바꿔 최신 표식이 남는지 확인합니다. [store.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/web/src/pages/model/recover/store.ts:132) · [model-recover-block-tx.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/web/test/model-recover-block-tx.test.ts:115)
- **TP2604f-R2-01 남은 부분 · 고침.** 요청 직전 시각보다 오래된 표식만 삭제하므로 요청 이후와 같은 밀리초에 기록된 표식은 남습니다. 해제 판정 요청에는 `Cache-Control: no-cache, no-store`와 `Pragma: no-cache`가 `fetch`까지 전달됩니다. [hiddenGate.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/web/src/pages/model-confirm/hiddenGate.ts:38) · [store.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/web/src/pages/model/recover/store.ts:329) · [modelVersionsPort.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/web/src/pages/model-confirm/modelVersionsPort.ts:18) · [fetch.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/packages/api-client/src/fetch.ts:101)

**Followups 후보**

**[TP2604f-R4-01] 중간 · [model-confirm-hidden.test.ts:293](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/web/test/model-confirm-hidden.test.ts:293)**  
문제 — 일반 목록 요청에만 캐시 우회 헤더를 붙이고 해제 판정 요청에서 빠뜨려도 현재 헤더 단언은 통과할 수 있습니다.  
근거 — 수정 4 지시서는 해제 판정 요청의 캐시 우회를 요구합니다. 테스트는 전체 요청에서 헤더가 있는 요청과 없는 요청이 각각 한 번 이상 있었는지 집계합니다.  
제안 — 표식 해제를 일으킨 `edit` 응답에 대응하는 요청의 두 헤더를 직접 확인합니다.

지정 diff를 정적 검토했습니다. `git diff --check`는 종료 코드 0이었으며, 테스트는 미실행입니다.