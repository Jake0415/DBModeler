치명 0 · 높음 0 · 중간 1 · 낮음 0

막는 실패 0 · outcome `succeeded`

**TP2F479-01 고침.** `runTableDefQueue`에서 마지막 DB 조회가 끝난 뒤, XLSX 작성 직전에 작업 연결을 `pg_terminate_backend`로 끊고 실제 `pg` 오류 이벤트를 기다린다. `6a19134`의 RED 기록에서 `broken` 전달을 제거하면 `stat`과 `rename`이 호출됐고, 작성 직후 검사만 제거하면 `stat`이 호출됐다. 두 경우 모두 새 단언이 실패했다. [outputs.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-f479/apps/api/test/integration/outputs.test.ts:539)

시험은 남은 큐를 먼저 비우고 자체 API 요청으로 대상 행을 만든다. 이 파일의 순차 실행에서 뒤따르는 시험과 큐 상태가 간섭하는 경로는 확인되지 않았다. 대상 행이 `running`에 남았다가 다음 큐 실행에서 `stale: 1`로 회수되어 `failed`가 되는지, 파일 키와 해시가 `null`이고 두 파일이 모두 없는지 확인한다. [행 준비](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-f479/apps/api/test/integration/outputs.test.ts:529) · [회수 단언](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-f479/apps/api/test/integration/outputs.test.ts:560)

**[TP2F479-R1-01] 중간 · 후속 · [outputs.test.ts:563](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-f479/apps/api/test/integration/outputs.test.ts:563)**  
클라이언트 오류 이벤트는 작성 전 단절을 확인하지만, 서버의 세션 잠금 해제까지 보장하지 않는다. 서버 정리가 늦으면 다음 큐 실행이 `stale: 0`을 반환할 수 있다. 종료 대기 시간이 있는 `pg_terminate_backend`로 세션 종료 성공을 확인하면 회수 단언의 타이밍 의존성을 없앨 수 있다.

`git diff --check` 통과. 시험은 재실행하지 않았다. RED와 통합 시험 25/25 결과는 커밋 기록에서 확인했다.