치명 0 · 높음 2 · 중간 1 · 낮음 0  
막는 실패 2 · `outcome: failed`

- **TP2502-01 · 안 고침.** 등록·문서 반려·항목 반려·회수·마지막 승인은 모두 `appr.notify`를 발행한다. 처리기는 모델 문서와 없는 문서를 건너뛰고, 이름 역참조로 찾은 머리 자신의 기준으로 `stale`을 표시한다. 조건부 갱신은 읽은 뒤 기준이 더 새로워진 머리를 보호한다. 재구축 도중 들어온 전이는 아래 지적처럼 유실될 수 있다. [approvals.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/api/src/approvals/approvals.service.ts:494) · [notify.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/notify.ts:25)
- **TP2502-02 · 안 고침.** 통합 시험에 `items` 삭제 후 투영 행·역참조 제거와 묘비 생성, 규칙 판 `1 → 2` 주입 후 `full` 재구축과 DB의 `rules_ver = 2` 단언이 추가됐다. 제품 기본값은 `JUDGE_RULES_VER = 1`이다. 늦은 작업의 `t2` 재삽입 거부는 검증하지 못한다. [judge.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/test/integration/judge.test.ts:465) · [std-align.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/packages/domain/src/std-align.ts:35)

**[TP2502-R1-01] 높음 · [notify.ts:44](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/notify.ts:44)**  
문제: `stale` 머리의 `full` 작업이 입력을 읽은 뒤 사전 신청이 회수되면, 회수 이벤트는 그 머리를 건너뛴 채 전달 완료된다. 진행 중인 작업이 회수 전 판정을 `fresh`로 커밋하면 이후 훑기도 그 판정을 건너뛴다.  
근거: 수정 1 지시서 01은 사전 신청 전이의 재판정을 요구한다. 회수는 사전 세대를 올리지 않고, 훑기는 기준이 같은 `fresh` 머리를 건너뛴다. [T-P2-502-fix1.md](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/docs/impl/specs/T-P2-502-fix1.md:7) · [plan.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/plan.ts:44)  
제안: 재구축이 입력을 읽은 뒤 들어온 전이를 커밋 후에도 감지할 수 있게 남기고, 그 순서를 통합 시험으로 고정한다.

**[TP2502-R1-02] 높음 · [judge.test.ts:473](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/test/integration/judge.test.ts:473)**  
문제: 늦은 작업의 변경 단어 `배달`은 삭제 대상 `t2`(`수령주소`)를 영향 목록에 넣지 않는다. `t2`를 넣어도 현재 시험 순서에서는 삭제 작업이 머리 세대를 먼저 올려, 늦은 쓰기가 묘비 비교 전에 거부된다.  
근거: 수정 1 지시서 02는 늦은 재삽입 방지를 DB에서 단언하도록 요구한다. 저장소는 항목별 묘비를 읽기 전에 머리 기준을 검사한다. [T-P2-502-fix1.md](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/docs/impl/specs/T-P2-502-fix1.md:11) · [judge-store.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/packages/db/src/judge-store.ts:168)  
제안: 늦은 쓰기에 `t2`를 포함시키고, 머리 기준은 통과하지만 묘비 기준에서 거부되는 상태를 만들어 행·역참조가 되살아나지 않는지 확인한다.

**[TP2502-R1-03] 중간 · [notify.ts:57](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/notify.ts:57)**  
문제: `stale` 표시 후 `judge.scan` 전송이 실패하면, 재시도에서 새로 표시한 머리가 0개라 전송을 다시 시도하지 않는다. 복구는 주기 훑기에 의존한다.  
근거: outbox는 실패한 행을 재시도 대상으로 기록하고 다음 행의 처리를 계속한다. 처리기의 깨우기 조건은 이번 호출에서 상태를 바꾼 머리만 센다. [outbox.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/jobs/outbox.ts:74)  
제안: 영향 머리가 이미 `stale`인 재시도에서도 깨우기를 다시 요청한다.

보고 사항 · `extra.reqDoc`으로만 연결되고 이름 역참조가 일치하지 않는 항목은 영향 머리 탐색에서 빠진다. [context.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/context.ts:65)

`b3a3b9a...5a5c568` 정적 재리뷰를 수행했다. `git diff --check`는 통과했으며 시험은 실행하지 않았다.