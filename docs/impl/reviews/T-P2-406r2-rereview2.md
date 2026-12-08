치명 1 · 높음 2 · 중간 0 · 낮음 0

T-P2-406r2 재리뷰 2 · `fa42d3c...8b8a94d` · outcome `failed`

- **R1-01 안 고침 · 치명.** 엔터티 추가 후 삭제 사례는 고쳤습니다. 기존 보기에 엔터티를 배치했다가 ACK 전에 빼면 `Y.Map.delete()`로 배치 키가 사라집니다. 서버에 배치만 저장됐을 때 `P:<보기>:<엔터티>` 키가 `touched`에 없어 복구 비교에 삭제 행이 나오지 않습니다. 수정 2 지시서 §조정자 판정은 미확인 트랜잭션이 건드린 모든 항목 키를 보존하도록 요구합니다. [viewOps.ts:80](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/views/viewOps.ts:80) · [items.ts:70](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/recover/items.ts:70)
- **R1-02 고침 확인.** 비교 행을 만드는 단계에서 `baseSeq`를 계산해 `cmp`에 저장합니다. 선택 되돌리기와 전체 되돌리기 모두 요청에 `cmp.baseSeq`를 사용합니다. [WorkPanel.tsx:105](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/panel/WorkPanel.tsx:105)
- **R1-03 안 고침 · 높음.** 전체 되돌리기에서 409가 오면 이전 체크를 넘깁니다. 다만 `W:` 덮기 행의 서명은 살아 있는 항목에서 현재 값을 읽으므로, 지운 항목의 보관값이 `B → C`로 바뀌어도 변경 필드가 같으면 이전 선택을 그대로 잇습니다. 목업은 보관값을 포함한 비교 설명으로 변경 여부를 판정합니다. [checkpointPort.ts:176](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/history/checkpointPort.ts:176) · [app.js:2271](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/docs/ux/mockups/assets/app.js:2271) · [model.html:2535](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/docs/ux/mockups/model.html:2535)
- **R1-04 고침 확인.** [되살리기]에서 `touched`를 다시 저장합니다. 회귀 시험은 순변경 0인 사본을 되살린 뒤 `touched`와 비교 대상 건수가 복원되는지 단언합니다. [RecoverBand.tsx:201](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/recover/RecoverBand.tsx:201) · [model-recover-page.test.ts:256](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/test/model-recover-page.test.ts:256)

**[TP2406r2-R2-01] 높음 · 이번 수정의 회귀 · [items.ts:70](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/recover/items.ts:70)**

- **문제** — 같은 보기에서 A의 위치만 옮겨도, 이미 지워진 B의 배치 키까지 `touched`에 들어갑니다. 이후 동료가 B를 되살리면 복구 비교에 손대지 않은 B의 배치가 삭제 후보로 나타납니다.
- **근거** — 수정 2에서 `docKeys()`가 보기의 원시 배치 맵을 순회하고 `keysOfIds()`가 보기 ID 하나로 배치 전체를 포함합니다. 지워진 B의 배치는 기준본과 보관본의 살아 있는 항목 목록에서 빠지므로, 서버에서 B가 살아나면 새 비교 루프가 해당 키를 삭제 행으로 만듭니다. [items.ts:80](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/recover/items.ts:80) · [snapshot.ts:131](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/packages/model-doc/src/snapshot.ts:131) · [compare.ts:101](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/recover/compare.ts:101)
- **제안** — 트랜잭션에서 실제로 변경된 `P:<보기>:<엔터티>` 키를 기록하고, 같은 보기의 다른 배치가 복구 비교에 섞이지 않는지 단언합니다.

`git diff --check fa42d3c...8b8a94d` 종료 코드 0. 파일 읽기와 Git diff로 검토했으며 시험은 실행하지 않았습니다.