치명 0 · 높음 2 · 중간 2 · 낮음 0

`outcome: failed` · `356f09f...250862c` 읽기 전용 리뷰

**[TP2502-01] 높음 · [context.ts:127](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/context.ts:127)**  
문제: 사전 신청의 등록·회수·항목 반려만으로 판정이 바뀌지만, 해당 변경은 투영 세대를 올리지 않는다. 예를 들어 이미 `T-WAIT`인 용어 신청을 회수하면 602 재검사는 열린 신청에서 제외하지만, worker는 기존 투영을 `fresh`로 계속 반환할 수 있다.  
근거: T-P2-502 할 일 3, D-055 ③, 설계 §13.3. `decideTarget`은 원본과 세대가 그대로인 `fresh` 머리를 건너뛴다. 0013의 세대 트리거는 `appr.documents`와 `appr.doc_items` 변경을 추적하지 않는다.  
제안: 판정에 영향을 주는 신청 전이를 세대와 영향 참조에 반영하는 계약을 마련하고, 최초 투영 이후 신청을 회수하거나 항목을 반려하는 통합 시험을 추가한다.

**[TP2502-02] 높음 · [judge.test.ts:255](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/test/integration/judge.test.ts:255)**  
문제: 삭제 시험은 `full` 쓰기를 단언해 `items`의 `removeItemIds`·묘비·늦은 재삽입 방지를 검증하지 않는다. 낮은 `rules_ver` 머리를 실제로 `full`로 갱신하는 통합 시험도 빠져 있다.  
근거: T-P2-502 통합 시험표의 ‘항목 지움 뒤 items’와 ‘JUDGE_RULES_VER보다 낮은 머리’. 후자는 단위 시험에서 `decideTarget`의 반환값만 확인한다.  
제안: `items` 삭제 후 투영 행·역참조·묘비와 늦은 쓰기 결과를 DB에서 단언한다. 이전 규칙 판의 머리를 대상으로 훑기와 쓰기를 거쳐 `rules_ver`가 올라가는 경로도 검증한다.

**[TP2502-03] 중간 · [install.ts:155](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/install.ts:155)**  
문제: 1분 cron은 `singletonKey` 없이 등록된다. pg-boss의 `exclusive` 큐에서 cron의 빈 키와 주기·LISTEN·outbox의 `scan` 키가 달라 훑기가 겹쳐 실행될 수 있다.  
근거: T-P2-502 공통 설계의 훑기 중복 억제 조건과 pg-boss 12.41.0의 `exclusive` 유일 인덱스.  
제안: cron에도 같은 `singletonKey`를 전달하고, 다른 경로로 훑기가 실행 중일 때 cron 발행이 억제되는지 확인한다.

**[TP2502-04] 중간 · [scan.ts:112](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/scan.ts:112)**  
문제: 훑기가 계획을 읽은 뒤 기존 빌드가 같은 세대의 투영을 `fresh`로 커밋하면, 늦은 훑기가 그 머리를 다시 `stale`로 표시할 수 있다.  
근거: T-P2-502 할 일 7은 아직 갱신하지 못한 머리에만 `stale`을 표시하도록 한다. 현재 훑기는 계획에서 본 머리 기준 대신 목표 세대를 전달하고, `markJudgeHead`는 같은 세대의 상태 변경을 허용한다.  
제안: `stale` 표시를 계획 당시의 머리 기준과 상태가 여전히 일치할 때만 적용한다.

빌드 읽기는 `REPEATABLE READ` 한 트랜잭션을 사용하고, 쓰기 묶음은 한 트랜잭션에서 커밋된다. judge-store는 이미 반영된 더 새 결과와 현재 버전에 맞지 않는 원본의 쓰기를 건너뛴다. `judge_dirty` 삭제 상한은 훑기 스냅샷에서 정하므로 이후 세대의 새 행은 보존된다. worker 쓰기는 `neodb_app`에 허용된 투영 표와 `judge_dirty` 삭제 범위에 있다.

통합 파일의 `it` 14개에서 명시적 skip은 발견되지 않았다. 채널명 사례는 문자열만 단언하며, 실제 pg-boss와 LISTEN 경로는 별도 사례에서 DB 상태를 단언한다. 시험은 실행하지 않았다. `git diff --check`는 `scan.ts:145`의 파일 끝 빈 줄을 보고했다. 검수 정책은 양쪽 모두 현재 기본값을 사용하고, 602만 저장된 `check_ver`의 일치 여부를 보고한다. 제공된 커버리지는 `jobs/index.ts` 60.6%, `table-def-wake.ts` 78.4%다.