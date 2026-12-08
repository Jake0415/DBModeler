치명 0 · 높음 0 · 중간 0 · 낮음 1

T-P2-406r2 재리뷰 3 · `8b8a94d...beb7678` · outcome `succeeded`

- **R1-01 고침 확인.** `transaction.changed`의 삭제 키를 `P:<보기>:<엔터티>`로 기록합니다. 회귀 테스트는 ACK 전에 뺀 배치가 서버에만 남았을 때 복구 비교에 삭제 행이 나오는지 확인합니다. [items.ts:79](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/recover/items.ts:79) · [model-recover-units.test.ts:607](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/test/model-recover-units.test.ts:607)
- **R1-03 고침 확인.** `keptItems`는 `allItems`와 같은 방식으로 사본의 삭제 표시를 걷어 냅니다. 회귀 테스트는 변경 필드가 같아도 보관값이 B에서 C로 바뀌면 이전 덮기 선택을 해제하는지 확인합니다. [checkpointPort.ts:179](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/history/checkpointPort.ts:179) · [model-history-port.test.ts:262](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/test/model-history-port.test.ts:262)
- **R2-01 고침 확인.** `docKeys`와 `keysOfIds`를 제거했습니다. 회귀 테스트는 A의 위치만 옮겼을 때 A의 배치 키만 기록되고, 동료가 B를 되살려도 B의 배치가 복구 후보에 나오지 않는지 확인합니다. [model-recover-units.test.ts:627](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/test/model-recover-units.test.ts:627)
- **갱신 출처 확인.** 로컬 원자 편집은 `LOCAL`로 기록됩니다. 실제 서버 갱신은 `FROM_SERVER`로 적용되고 Yjs에서 `tr.local`이 `false`가 되므로 기록 조건을 통과하지 않습니다. [keep.ts:237](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/recover/keep.ts:237) · [session.ts:391](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/collab/session.ts:391)

**[TP2406r2-R3-01] 낮음 · 후속 후보 · [checkpointPort.ts:197](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/history/checkpointPort.ts:197)**  
문제 — 보관값의 유니코드 표현만 바뀌면 비교 결과가 같아도 이전 덮기 선택이 해제될 수 있습니다.  
근거 — `allItems`는 `canonicalize`로 문자열을 NFC 정규화하고, `keptItems`는 `docItems`의 `JSON.stringify`로 원문을 서명에 넣습니다. [checkpoint-restore.ts:83](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/packages/model-doc/src/checkpoint-restore.ts:83) · [snapshot.ts:185](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/packages/model-doc/src/snapshot.ts:185)  
제안 — 덮기 행의 값 서명에 비교와 동일한 정규화 규칙을 적용합니다.

`git diff --check`는 종료 코드 0입니다. 파일 읽기와 Git diff로 검토했으며 시험은 실행하지 않았습니다.