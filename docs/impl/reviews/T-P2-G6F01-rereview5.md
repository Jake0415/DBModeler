치명 0 · 높음 1 · 중간 0 · 낮음 1

**T-P2-G6F01 재리뷰 5** · `9355363...f7d1955` · `outcome` `failed` · 참고 1건

**TPG6F01-R4-01 고쳐짐.** 엔터티와 메모가 공통 `dragFrom`을 탑니다. 바뀐 보기나 배치에서 놓으면 덧그림을 지우고, 좌표 쓰기와 통합 이동 안내 전에 종료합니다. 판정 키는 영역·보기·배치 값으로 구성되며, 영역 전환으로 편집기가 교체되면 기존 세션의 닫힘 검사에서 쓰기를 차단합니다. 덧그림은 노드 좌표에만 적용되므로 지울 때 선택 ID는 바뀌지 않습니다. [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f01/apps/web/src/pages/model/ModelPage.tsx:686)

**[TPG6F01-R5-01] 높음 · 수정 5의 회귀**

- 통합에서 엔터티나 메모를 끌다가 `Alt+1`로 논리에 전환하고, 포인터를 움직인 뒤 `Alt+3`으로 통합에 돌아와 바로 놓으면 이동이 저장되지 않습니다. 논리 배치에서의 포인터 이동이 `moved`를 `null`로 지웁니다. 시작과 종료 범위가 같아도 저장 콜백이 실행되지 않아 끌기 전 좌표가 남습니다. [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f01/apps/web/src/pages/model/ModelPage.tsx:694)
- 재리뷰 지시서 14행은 시작과 종료 범위가 같으면 저장하도록 명시합니다. 원래 범위로 돌아올 때 유효한 끌기 좌표를 덧그림에 복원하고, 놓을 때 화면에 표시한 좌표를 저장하도록 제안합니다. [T-P2-G6F01-rereview5.md](/D:/project/DBModeler/docs/impl/specs/T-P2-G6F01-rereview5.md:14)

**[TPG6F01-R5-02] 낮음 · 참고**

- 물리 배치로 전환하는 엔터티 시험은 놓기 직전 좌표 `held`와 놓은 뒤 좌표만 비교합니다. 두 시점에 같은 덧그림이 남아도 이 단언은 통과합니다. 전환 후 포인터를 움직였을 때 물리 배치의 원래 좌표를 직접 단언하면 덧그림 제거까지 확인할 수 있습니다. [model-canvas-g6f01.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f01/apps/web/test/model-canvas-g6f01.test.ts:1127)

새 시험 5건은 문서 쓰기 횟수와 저장 좌표를 확인하고, 엔터티 시험에서 통합 이동 안내도 확인합니다. 수정 4의 기존 기대값 12건은 유지됐고, `n.which`의 `[2]` 단언으로 두 번째 예약만 실행되는지 확인합니다. `git diff --check`는 종료 코드 0이었으며, 시험은 실행하지 않았습니다. [model-canvas-g6f01.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f01/apps/web/test/model-canvas-g6f01.test.ts:1085)