치명 0 · 높음 1 · 중간 0 · 낮음 0

**T-P2-406kc 재리뷰 4 · `dc0f8d4...e3e6fcd` · outcome `failed`**

**TP2406kc-R3-01 안 고침.** `SET LOCAL` 응답을 기다리는 동안 기한이 만료되거나 종료 신호가 오면, 추가된 `left()`가 조회를 막고 트랜잭션을 되돌립니다. 다만 이 검사는 `limit()` 내부에 있습니다. 검사 직후 `await limit()`의 다음 코드가 실행되기 전에 기한이 만료되면, `tx.execute(q)`가 재확인 없이 새 조회를 시작할 수 있습니다. [run.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kc/apps/collab/src/batch/run.ts:94)

수정 지시서는 `await limit()`이 끝난 뒤 `tx.execute(q)` 바로 앞에서 `left()`를 호출하도록 명시합니다. 조회 직전에 재확인하면 남은 경합을 막을 수 있습니다. [수정 4 지시서](/D:/project/DBModeler/docs/impl/specs/T-P2-406kc-fix4.md:5) · [기한 규칙](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kc/docs/impl/specs/T-P2-403b.md:55)

추가된 테스트 두 건은 `SET LOCAL` 응답을 풀기 전에 만료 또는 종료가 발생하는 경우를 다룹니다. 정적 검토에서 `git diff --check`는 종료 코드 0이었으며, 테스트는 실행하지 않았습니다. [회귀 테스트](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kc/apps/collab/test/checkpoint-406kc.test.ts:267)