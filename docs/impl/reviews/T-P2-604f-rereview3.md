치명 1 · 높음 0 · 중간 0 · 낮음 0

**결과 `failed`** · T-P2-604f 재리뷰 3 · `21fbf82...941a306`

**TP2604f-R2-01 · 안 고침** — 해제 호출은 `hiddenGate.releaseIfServerEdit` 한 곳으로 모였습니다. React Query의 캐시된 `edit`는 재조회만 시작하고, 같은 영역·버전의 `edit` 응답을 받은 뒤 해제를 시도합니다. 브라우저 HTTP 캐시까지 우회하는 설정은 확인되지 않았고, 공유 표식은 요청 시작 뒤에 생긴 차단도 삭제할 수 있습니다. [hiddenGate.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/web/src/pages/model-confirm/hiddenGate.ts:37) · [fetch.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/packages/api-client/src/fetch.ts:105)

**[TP2604f-R3-01] 치명 · `apps/web/src/pages/model/recover/store.ts:302`**  
**문제** — 공유 표식의 시각 비교와 삭제가 별도 IndexedDB 트랜잭션에서 실행됩니다. 그 사이 다른 탭이 새 거부 표식을 기록하면, 이전 `edit` 응답으로 최신 표식까지 지울 수 있습니다. 거부를 받은 탭의 메모리 차단은 남지만, 메모리 차단이 없는 탭의 `get`·`list`는 결재 중 사본을 다시 반환할 수 있습니다. [store.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/web/src/pages/model/recover/store.ts:302)  
**근거** — D-066 §결정 1·2는 다른 탭과 새 화면에서도 열람 가능 여부를 다시 확인할 때까지 차단을 유지하도록 요구합니다. [D-066](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-505b/docs/impl/decisions/D-066-p2-604f-hidden-recover-copy.md:6)  
**제안** — 공유 표식의 조회·시각 비교·조건부 삭제를 하나의 `readwrite` 트랜잭션으로 묶고, 다른 탭의 재차단과 해제가 겹치는 경우를 회귀 테스트에 추가합니다.

지정 diff를 정적 검토했습니다. 기준 문서는 `t-p2-505b`의 사본을 읽었습니다. `git diff --check`는 종료 코드 0이며, 테스트는 실행하지 않았습니다.