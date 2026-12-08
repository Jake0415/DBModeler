치명 0 · 높음 3 · 중간 0 · 낮음 0

T-P2-501 재리뷰 1 (`7a7b28b...1ed7b9e`) · 막는 실패 3건(이전 지적 일부 미해결 2건 · 회귀 1건) · outcome `failed`

- **TP2501-01 고침.** `full`은 머리를 잠근 뒤 기존 속성·엔터티 행과 묘비를 비교하고, 앞선 기준이 하나라도 있으면 전체 교체를 건너뜁니다. [judge-store.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/db/src/judge-store.ts:135)
- **TP2501-02 고침.** `items`가 머리와 삭제 기준을 비교해 늦은 재삽입을 막습니다. `full`은 묘비를 정리하고, 버전 삭제는 머리를 거쳐 묘비까지 CASCADE됩니다. 앱은 CRUD, 읽기 역할은 SELECT 권한을 받습니다. [judge-store.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/db/src/judge-store.ts:165) · [0013_judge_projection.sql](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/db/migrations/0013_judge_projection.sql:130)
- **TP2501-03 고침.** `full`과 `items`는 버전 행을 `FOR SHARE`로 잠그고, `edit`이면 작업본을, `review`·`confirmed`이면 현재 스냅샷 해시를 확인합니다. `markJudgeHead`의 잠금 누락은 04에 기록했습니다. [judge-store.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/db/src/judge-store.ts:83)
- **TP2501-04 일부 안 고침 · 높음.** 필수 `basis`와 조건부 단일 `UPDATE`는 반영됐습니다. 다만 버전 확인은 잠금 없는 `EXISTS`라서, 제출이 동시에 커밋되면 이전 `edit` 상태를 읽은 갱신이 작업본 머리를 고칠 수 있습니다. 수정 1 지시서의 원본 검사를 충족하려면 버전 행을 먼저 `FOR SHARE`로 잠그고 같은 트랜잭션에서 조건부 갱신해야 합니다. [judge-store.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/db/src/judge-store.ts:231)
- **TP2501-05 고침.** `TRUNCATE`의 `*`를 해당 참조 종류 전체로 해석하며, 트리거부터 영향 항목 조회까지 확인하는 통합 시험이 추가됐습니다. [judge.integration.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/db/test/integration/judge.integration.ts:290)
- **TP2501-06 일부 안 고침 · 높음.** 정규식 메타 문자는 이스케이프하지만 상태 필터가 분해에 의존하는 `okapply`·`req` 행을 누락합니다. `고객`과 `번호`로 분해되어 `T-HAVE`였던 행은 `고객번` 추가 후 `호`가 미등록이면 판정이 바뀝니다. 새 단어는 기존 역참조에도 없습니다. §13.3에 맞춰 분해 의존 여부로 후보를 고르고 이 사례를 시험해야 합니다. 200개 키·2만 행 성능 시험의 소스는 확인했습니다. [judge-store.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/db/src/judge-store.ts:247) · [std-judge.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/rules/src/std-judge.ts:130)
- **TP2501-07 고침.** 조각의 `if`/`then` 18개가 `alignWatch`의 필수 키와 일치합니다. `alignWasMissing`과 각 키의 누락을 거부하는 시험도 확인했습니다. [std-align.openapi.json](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/api-client/contract/fragments/std-align.openapi.json:2362) · [std-align-fragment.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/api-client/test/std-align-fragment.test.ts:151)

**[TP2501-R1-01] 높음 · 회귀** [judge-store.ts:219](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/db/src/judge-store.ts:219)  
문제 — 세대 5 투영에 세대 6 작업이 `stale` 또는 `failed`를 표시하면 행은 세대 5에 남고 머리만 6으로 올라갑니다. 이후 같은 세대 6의 `full`이 동일 기준으로 건너뛰어 재구축할 수 없습니다.  
근거 — 수정 1에서 상태 갱신도 기준을 항상 올리도록 바뀌었습니다. `full`은 같은 원본에서 더 높은 기준을 요구합니다. §13.3은 전체 재구축을 요구합니다.  
제안 — 상태 표시와 실제 반영 기준을 구분하고, 같은 기준으로 재구축을 재시도하는 회귀 시험을 추가합니다.

0000~0012 변경 없음, 0013 스냅샷의 `prevId`와 저널 순서 일치, `judge_gone` 정의 일치, 데이터 삭제 구문 없음까지 확인했습니다. `git diff --check`는 통과했습니다. 테스트는 실행하지 않았습니다.