치명 0 · 높음 0 · 중간 0 · 낮음 1

T-P2-501 재리뷰 3 (`0d27a64...89c3a71`) 통과 · 막는 실패 0건 · `outcome` `succeeded`

**TP2501-R1-01 고침.** `stale`·`failed`·`building`은 상태와 오류 코드, `updated_at`만 갱신합니다. 반영 기준·집계·구축 시각은 `fresh`이거나 상태를 생략한 호출에서만 갱신할 수 있습니다. `counts`와 `built`를 무시하는 선택은 적절합니다. 원본·세대 검사를 통과한 상태 표시가 이 인자들 때문에 거부되어 머리가 `fresh`로 남는 일을 피합니다. [갱신 분기](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/db/src/judge-store.ts:225)

새 통합 시험은 세 상태에 다른 집계와 `built: true`를 전달하고, DB를 다시 읽어 상태 전환과 기존 사전 세대·집계·구축 시각의 보존을 직접 단언합니다. `fresh` 호출 뒤에는 세 값의 갱신도 단언합니다. [통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/db/test/integration/judge.integration.ts:394)

**참고(followups)**

- **[TP2501-R3-01] 낮음** · [judge.integration.ts:383](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/db/test/integration/judge.integration.ts:383)  
  **문제** 시험 제목에 상태 생략이 명시되어 있지만 해당 호출이 없습니다.  
  **근거** 갱신을 확인하는 호출은 `state: 'fresh'`만 사용합니다. [갱신 단언](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-501/packages/db/test/integration/judge.integration.ts:398)  
  **제안** 상태를 생략한 호출을 추가해 기존 상태와 오류 코드의 보존, 반영 기준·집계·구축 시각의 갱신을 단언합니다.

`git diff --check`는 종료 코드 0이었습니다. 통합 시험은 실행하지 않았습니다.