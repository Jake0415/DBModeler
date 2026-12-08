치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**T-P2-602m 재리뷰 1** · `96779fa...12fc7f2` · outcome `succeeded`

- **TP2602m-01 고침.** `submissionOf`는 숫자 `ref.ver`를 보존하고 `null`·`undefined`일 때는 키를 생략한다. 판이 없는 기존 확정본의 정규화 입력과 골든 픽스처의 기대 해시가 동일함을 diff로 확인했다. `docFromBase` 복원에서도 `ref.ver`가 전달되며, 602m 선택 칸 전체의 `submissionOf`·`canonicalJson` 보존을 회귀 테스트가 다룬다. rules 제품 코드 변경은 승인된 참조 분기와 타입 범위에 있다. [snapshot-hash.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602m/packages/rules/src/snapshot-hash.ts:70) · [골든 테스트](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602m/packages/rules/test/snapshot-hash.test.ts:114) · [복원 테스트](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602m/apps/collab/test/freeze-602c.test.ts:360)
- **TP2602m-02 고침.** `ixValue`·`uksValue`는 빈 배열 여부보다 배열 형식을 먼저 검사한다. `setEntityKeys`와 `addEntity` 모두 문서 쓰기 전에 검증하므로 잘못된 입력은 예외를 던지고 문서를 그대로 둔다. 회귀 테스트는 `{ length: 0 }` 등 비배열 입력과 기존 스냅샷 보존을 검사한다. [mark-values.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602m/packages/model-doc/src/mark-values.ts:29) · [회귀 테스트](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602m/packages/model-doc/test/std-marks-602m.test.ts:166)

지정된 수정·재리뷰 문서와 이전 리뷰 원문은 worktree에서 찾을 수 없어 대화에 제공된 지시를 기준으로 검토했다. `git diff --check`는 통과했고 테스트는 실행하지 않았다.