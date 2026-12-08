치명 0 · 높음 1 · 중간 0 · 낮음 0

**T-P2-406kc 재리뷰 3 · `7147ddc...dc0f8d4` · outcome `failed`**

**TP2406kc-R1-02 미해결.** 기한 만료나 종료 신호에 503을 반환하는 경합 처리와 늦은 200을 막는 재확인은 반영됐습니다. 다만 503을 반환한 뒤에도 새 조회 문장이 시작될 수 있습니다.

**[TP2406kc-R3-01] 높음 · `apps/collab/src/batch/run.ts:95`**

- 문제 — `await limit()`이 `SET LOCAL`의 응답을 기다리는 사이 기한이 만료되거나 종료 신호가 오면 `Promise.race`는 503으로 끝납니다. 이후 `SET LOCAL`이 완료되면 취소 여부를 재확인하지 않고 `tx.execute(q)`로 새 조회를 시작합니다. 이 조회는 취소 전에 설정한 문장 기한까지 DB 연결을 점유할 수 있습니다. [run.ts:95](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kc/apps/collab/src/batch/run.ts:95)
- 근거 — 기한 초과 시 묶음을 되돌려야 하며, 종료 신호 뒤 완료까지 기다릴 수 있도록 수용한 범위는 이미 실행 중이던 문장입니다. [T-P2-403b.md:55](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kc/docs/impl/specs/T-P2-403b.md:55) · [재리뷰 지시서:8](/D:/project/DBModeler/docs/impl/specs/T-P2-406kc-rereview3.md:8)
- 제안 — `await limit()` 직후, `tx.execute(q)` 직전에 `left()`를 다시 호출합니다. `SET LOCAL` 응답을 지연시킨 상태에서 취소한 뒤 응답을 풀어도 조회가 시작되지 않고 트랜잭션이 되돌려지는지 시험으로 확인합니다.

정적 검토를 수행했고 `git diff --check`는 종료 코드 0이었습니다. 테스트는 실행하지 않았습니다.