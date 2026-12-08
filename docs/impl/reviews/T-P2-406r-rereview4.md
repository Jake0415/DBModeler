치명 2 · 높음 0 · 중간 0 · 낮음 0

T-P2-406r 재리뷰 4 (`d4b6f67...4c6ac75`) · outcome `failed`

- **TP2406r-R3-01 — 고침 확인, 기존 재현 순서 기준.** `A → B → A`에서 첫 `A`만 ACK되면 미확인 편집이 남아 사본 삭제가 시작되지 않습니다. `B`가 ACK된 뒤에도 최초 기준본과 최종 `A`의 차이가 사본에 남습니다. 여러 항목을 편집한 경우의 새 회귀는 R4-01에 기록했습니다. [keep.ts:140](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/keep.ts:140) · [회귀 테스트:338](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/test/model-recover-units.test.ts:338)
- **TP2406r-R3-02 — 고침 확인.** 첫 쓰기 중 최종 ACK가 오면 `writing > 0`으로 정리가 큐에 들어갑니다. 쓰기가 끝난 뒤 미확인 편집 수를 다시 확인하므로, 그사이 새 편집이 들어오면 사본을 지우지 않습니다. [keep.ts:220](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/keep.ts:220) · [회귀 테스트:396](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/test/model-recover-units.test.ts:396)

**[TP2406r-R4-01] 치명 · [keep.ts:89](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/keep.ts:89)**  
문제 — 두 항목의 초기값이 `(X=0, Y=0)`일 때 `Y=1 → X=1 → X=0`을 편집하고 ACK 전에 보관합니다. `Y=1`과 `X=1`만 ACK되면 `covered()`가 화면과 사본 내용이 같다는 이유로 이동을 허용합니다. 마지막 `X=0` 저장이 실패하면 사본의 기준본과 사본 값이 모두 `X=0`이라 복구 비교에 `X`가 나타나지 않습니다.  
근거 — §5.6.1은 서버 저장 또는 복구 가능한 사본을 확인한 뒤 이동하도록 규정합니다. 수정 전 `flush`는 이 순서에서 `X=1`인 최신 서버 기준본으로 사본을 썼습니다. 수정 후에는 `covered()`에서 먼저 반환하고, `compareRows`는 기준본과 사본 값이 같은 항목을 제외합니다. [02-flows.md §5.6.1](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/docs/ux/02-flows.md:416) · [compare.ts:88](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/compare.ts:88)  
제안 — 현재 서버 기준본에 대한 미확인 변경이 기존 사본의 복구 행에 포함되는지 확인합니다. 빠진 행이 있으면 최신 기준본으로 다시 보관한 뒤 이동을 허용합니다.

**[TP2406r-R4-02] 치명 · [keep.ts:143](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/keep.ts:143)**  
문제 — `A` 사본을 보관한 뒤 최종 ACK로 삭제가 시작된 상태에서 `B → A`를 편집하고 `B`만 ACK되면, `flush`는 삭제 중인 `A` 사본을 근거로 이동을 허용합니다. `destroy()`도 같은 사본을 보고 쓰기를 건너뜁니다. 삭제가 완료되고 마지막 `A`가 서버에 저장되지 않으면 복구 사본이 없습니다.  
근거 — 삭제 완료까지 `held`가 유지되고, `covered()`는 삭제 진행 여부를 확인하지 않습니다. 수정 전 `flush`는 삭제 뒤에 쓰기를 큐에 넣어 서버 기준본 `B`에 대한 `A` 사본을 썼습니다. [keep.ts:171](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/keep.ts:171) · [keep.ts:248](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/keep.ts:248) · [02-flows.md §5.6.1](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/docs/ux/02-flows.md:423)  
제안 — 삭제 중인 사본을 보관 완료 판정에서 제외하고, 이동 전에는 큐에서 삭제 결과를 확인한 뒤 다시 판정합니다. 닫기 경로에서는 세션이 닫히기 전에 최신 사본을 떠서 삭제 뒤에 쓰도록 예약합니다.

`git diff --check d4b6f67...4c6ac75` 종료 코드 0. 판정은 정적 검토에 근거했으며, 실행 시험은 수행하지 않았습니다.