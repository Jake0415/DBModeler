치명 0 · 높음 1 · 중간 2 · 낮음 0  
막는 실패 1 · `outcome: failed`

- **TP2502-R1-01 · 안 고침.** 사전 신청 등록은 `rev = 1`인 문서를 추가해 SQL 워터마크를 2 올리고, 승인·반려·항목 반려·회수는 `rev`를 1씩 올린다. 짓기는 `REPEATABLE READ`에서 입력과 워터마크를 함께 읽고, 머리를 잠근 쓰기 트랜잭션에서 워터마크가 앞섰으면 `stale`로 남긴다. 통합 시험은 이 경로에서 `stale → full → fresh`와 `T-WAIT` 해소를 단언한다. 워터마크 재조회 뒤의 전이는 아래 경로에서 여전히 누락된다. [approvals.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/api/src/approvals/approvals.service.ts:264) · [build.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/build.ts:89) · [judge.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/test/integration/judge.test.ts:456)
- **TP2502-R1-02 · 고침.** 통합 시험에서 늦은 `items`는 `t2`를 포함하고, 세대 `g0 + 1`로 머리 `g0`를 통과한 뒤 묘비 `g0 + 2`에서 거부된다. DB의 `t2` 투영 행과 역참조가 계속 없고 묘비가 유지됨을 단언한다. [judge.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/test/integration/judge.test.ts:486) · [judge-store.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/packages/db/src/judge-store.ts:168)
- **TP2502-R1-03 · 고침.** 역참조로 찾은 `stale`·`failed`·`building` 머리를 `pending`에 포함해 훑기를 깨운다. 통합 시험은 `stale`의 재깨움을 단언한다. 여러 알림이 반복해서 전송을 요청할 수 있고, 대기·실행 중인 훑기는 싱글턴 키로 중복 억제된다. [notify.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/notify.ts:47) · [wake.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/wake.ts:4)

**[TP2502-R2-01] 높음 · [notify.ts:41](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/notify.ts:41)**  
문제 — 기존 머리가 있어도, 재구축에서 처음 추가되는 이름의 사전 신청이 워터마크 재조회 직후 회수되면 알림이 머리 잠금까지 도달하지 않는다.  
근거 — 수정 2의 R1-01 경로에서 알림은 커밋된 역참조로 잠글 머리를 먼저 고른다. 잠금에 도달한 알림은 짓기 커밋을 기다리지만, 새 역참조가 아직 미커밋이면 회수 전 `T-WAIT`가 `fresh`로 남고 다음 훑기도 그대로 건너뛸 수 있다. [build.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/build.ts:161) · [plan.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/plan.ts:47)  
제안 — 알림이 역참조를 고르기 전에 진행 중인 짓기와 동기화하거나, 다음 훑기가 머리에 반영된 사전 신청 워터마크를 비교하게 한다.

**[TP2502-R2-02] 중간 · 후속 · [notify.ts:47](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/notify.ts:47)**  
문제 — 알림은 머리 → 버전 순서로 잠근다. 버전 행을 물리 삭제하면 반대 순서로 잠겨 교착할 수 있다.  
근거 — `markJudgeHead`는 버전을 `FOR SHARE`로 읽고, 버전 삭제는 FK로 머리 삭제를 기다린다. 검토 범위의 제품 코드에서 버전 물리 삭제 호출은 확인되지 않았다. [judge-store.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/packages/db/src/judge-store.ts:241) · [0013_judge_projection.sql](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/packages/db/migrations/0013_judge_projection.sql:131)  
제안 — 짓기와 알림 모두 버전 → 머리 순서로 잠근다.

**[TP2502-R2-03] 중간 · 후속 · [build.ts:113](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/build.ts:113)**  
문제 — SQL에서 증가한 워터마크가 `Number` 변환 뒤 같은 값으로 반올림될 수 있다.  
근거 — 합계가 `2^53`이면 바로 다음 `rev + 1`을 `<=` 비교에서 놓친다.  
제안 — 워터마크를 `bigint`로 읽고 비교한다.

보고 사항 — 첫 구축도 워터마크 재조회 뒤 새 머리·역참조가 커밋되기 전까지 같은 틈이 남는다. `extra.reqDoc`으로만 연결된 항목도 이름 역참조 기반 영향 탐색에서 빠진다. [notify.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/notify.ts:41) · [context.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/context.ts:65)

`5a5c568...3d6af22` 정적 재리뷰와 `git diff --check`를 수행했다. 시험은 실행하지 않았다.