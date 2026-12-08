치명 1 · 높음 1 · 중간 0 · 낮음 0

T-P2-406r 재리뷰 3 (`c6fae9e...d4b6f67`) · outcome `failed`

- **TP2406r-R2-01 — 안 고침.** 삭제 중 문서 편집이 들어오면 다시 보관하고, 온라인 ACK 대기 중에도 자동 보관을 예약합니다. 부분 ACK로 서버 기준본만 바뀌는 경우에는 마지막 미저장 편집을 잃을 수 있습니다. 아래 R3-01에 같은 지적을 이어서 기록했습니다.
- **TP2406r-R2-02 — 고침 확인.** 재대조 결과의 `keys`와 `lone`을 새 창에 함께 넘겨 관계 단독 삭제 선택을 유지하고, 실제로 해제된 항목 수를 표시합니다. [RecoverBand.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/RecoverBand.tsx:160) · [CompareDialog.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/CompareDialog.tsx:45)
- **TP2406r-R2-03 — 고침 확인.** 동료가 수정한 관계를 양끝 엔터티 삭제가 다시 선택하면, 재대조에서 관계와 양끝 엔터티의 선택을 함께 풉니다. 추가 테스트는 재확인 없이 적용했을 때 관계와 양끝 엔터티가 보존되는지 단언합니다. [compare.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/compare.ts:302) · [model-recover-page.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/test/model-recover-page.test.ts:645)

**[TP2406r-R3-01] 치명 · [keep.ts:126](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/keep.ts:126)**  
문제: `A → B → A`를 차례로 편집해 사본을 만든 뒤, 첫 `A`의 ACK만 오면 화면과 서버 기준본이 같아 이동 전 사본 삭제를 시작합니다. 삭제 중 `B`의 ACK가 오면 서버 기준본은 `B`가 되지만 화면의 `rev`는 그대로입니다. `flush`는 순변경 0으로 이동을 허용하고, 닫기 경로도 같은 `wroteRev`를 보고 보관을 건너뜁니다. 마지막 `A`의 서버 저장이 실패하면 복구 사본이 없습니다.  
근거: 수정 3 지시서 할 일 1과 BH-model-503. 부분 ACK는 화면 문서를 변경하지 않고 서버 기준본만 갱신합니다. [session.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/collab/session.ts:347) · [02-flows.md §5.6.1](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/docs/ux/02-flows.md:416)  
제안: 보관 완료 판정에 서버 기준본의 변경도 반영하고, 닫을 때는 현재 미확인 편집을 담은 사본이 실제로 남아 있는지 확인합니다.

**[TP2406r-R3-02] 높음 · [keep.ts:165](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/keep.ts:165)**  
문제: 새 온라인 자동 보관의 첫 IndexedDB 쓰기 도중 최종 ACK가 오면 `wrote`가 아직 `false`라 삭제가 예약되지 않습니다. 뒤늦게 쓰기가 끝나면 서버 저장이 끝난 편집의 사본이 남습니다.  
근거: §5.6.1은 서버 저장이 확인되면 해당 탭의 사본을 지우도록 규정합니다. 추가 테스트는 보관이 끝난 뒤 ACK가 오는 순서만 확인합니다. [02-flows.md §5.6.1](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/docs/ux/02-flows.md:422) · [model-recover-units.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/test/model-recover-units.test.ts:241)  
제안: 진행 중인 쓰기 뒤에 ACK 정리를 예약하고, 그 시점에 새 미확인 편집이 있는지 다시 확인합니다.

`git diff --check c6fae9e...d4b6f67`는 종료 코드 0입니다. 실행 시험은 수행하지 않았습니다.