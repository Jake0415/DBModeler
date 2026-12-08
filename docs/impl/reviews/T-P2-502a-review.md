치명 0 · 높음 0 · 중간 3 · 낮음 0

**[TP2502a-01] 중간 · [0014_judge_reason_kind.sql](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502a/packages/db/migrations/0014_judge_reason_kind.sql:5)**  
문제 — 0013에서 허용한 행 종류 밖 사유나 `code`가 `NULL`인 엔터티의 사유가 기존 DB에 있으면 0014 적용이 실패한다. 검토 범위에서 투영을 채우는 운영 호출이나 시드는 확인되지 않았다.  
근거 — F-524와 0013의 사유 제약. 통합 시험은 빈 DB에 모든 마이그레이션을 적용한 뒤 새 제약을 확인한다.  
제안 — 기존 DB에서 두 새 제약에 위배되는 행이 0건인지 적용 전에 확인한다.

**[TP2502a-02] 중간 · [judge.integration.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502a/packages/db/test/integration/judge.integration.ts:356)**  
문제 — F-545의 잠금 대기 확인이 실패하면 `commit`을 건너뛰고 열린 트랜잭션의 연결을 풀에 반환한다. 버전 행 잠금이 남고 `markJudgeHead`의 결과도 기다리지 않아 이후 시험의 실패 원인이 될 수 있다.  
근거 — T-P2-502a §2 F-545. 새 대기 함수가 오류를 던질 수 있고 `finally`에서는 연결만 반환한다.  
제안 — 실패 시 롤백으로 잠금을 해제하고, 시작한 `markJudgeHead`가 끝난 뒤 연결을 반환한다.

**[TP2502a-03] 중간 · [judge.integration.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502a/packages/db/test/integration/judge.integration.ts:472)**  
문제 — 같은 기준으로 두 번 쓰는 시험은 `Promise.all`로 호출하지만, 두 번째 쓰기가 머리 잠금을 실제로 기다렸는지 확인하지 않는다. 첫 쓰기가 커밋된 뒤 두 번째가 머리를 읽어도 같은 단언을 만족한다.  
근거 — T-P2-502a §1 경합 조건. 현재 시험은 성공한 쓰기 하나와 그 쓰기의 최종 행·집계를 확인한다.  
제안 — 첫 쓰기의 커밋을 보류하고 두 번째 세션의 잠금 대기를 확인한 뒤 커밋한다.

**outcome `succeeded`** — 막는 지적 0건. 신선도 판정은 머리 `FOR UPDATE` 안에서 실행되며, 원본 순서와 앞선 행·묘비 검사를 거친 뒤 교체한다. 0014에 데이터 삭제는 없으며, 사유 상수 12개·3개는 `STD_REASONS` 및 D-048 ②와 일치한다. 저널과 스냅샷 연결은 0000~0014까지 일관된다. 변경된 시험에서 건너뛰기나 단언 누락은 확인되지 않았다. 검토는 `d608318...268ba22`의 정적 검토이며 시험은 실행하지 않았다.