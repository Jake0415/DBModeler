# T-P4-102 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 4d303c01)
```
• 치명 0 · 높음 6 · 중간 2 · 낮음 0
  [TP4102-01] 높음 · apps/api/src/iam/user-input.ts:128
  사용자 등록·수정 API가 사업 연결 필드인 projectId를 거부합니다. 설정에서 새 사업을 만들어도 계정을 연결할 수 없어 기
  간 연장과 종료가 처리할 계정을 찾지 못합니다. 통합 시험은 DB에 projectId를 직접 저장해 이 경로를 건너뜁니다. 목업의
  계정 사업 선택을 API 계약과 저장에 연결하고, 등록부터 종료까지 API로 검증해야 합니다. 근거 docs/ux/mockups/
  settings.html:682, apps/api/test/integration/org.test.ts:320.
  [TP4102-02] 높음 · apps/api/src/org/org.service.ts:206
  사업 종료가 인계 대상을 조회한 뒤 중지 대상 계정을 잠급니다. 그 사이 새 신청이 커밋되면 인계 목록에서 빠진 채 신청자
  계정이 중지됩니다. 기존 문서도 조회 뒤 결재가 끝나면 이미 종료된 문서의 신청자를 바꿀 수 있습니다. 중지 대상 계정과
  인계 대상을 기존 쓰기 경로와 호환되는 순서로 잠그고, 잠금 아래에서 대상과 상태를 다시 판정해야 합니다. 근거
  packages/api-client/contract/fragments/org.openapi.json:1136, docs/impl/p4-task-list.md:152.
  [TP4102-03] 높음 · apps/api/src/org/org.service.ts:171
  CI-14 인수자 판정이 결재 이력의 실제 처리자 whoId만 봅니다. DA 대리 승인 이
• [TP4102-03] 높음 · apps/api/src/org/org.service.ts:171
  인수자가 이전 DA 승인의 원 담당자(forId)였으면, 현재 단계를 처리할 수 없고 직접 승인한 사람도 아니어서 인계가 허용됩
  니다.
  CI-14와 org.openapi.json:1136에 맞춰 daIds로 실제 승인자와 원 담당자를 모두 확인해야 합니다.
  [TP4102-04] 높음 · apps/api/src/org/org-store.ts:60
  종류별 확인 권한만으로 완료 요청까지 보여 주므로, Admin이 자신과 무관한 완료된 이름·부서 요청을 볼 수 있고 기관 담당
  자는 같은 요청을 보지 못합니다.
  org.openapi.json:1453의 상태별 열람 규칙을 목록·상세에 공통 적용하고, 필터링이 끝난 뒤 건수와 커서를 계산해야 합니
  다.
  [TP4102-05] 높음 · e2e/behaviors/dictionary-g6b09.spec.ts:738
  기존 P3 시험은 정책 저장 200을 즉시 적용으로 간주합니다. 사전 최종 승인을 끄면 확인 대기 상태이므로, 시험이 정책을
  바꾸지 못한 채 다음 단계로 넘어갑니다.
  dictionary-p3cov-b.spec.ts:117과 e2e/scenarios/support.ts:257도 확인 요청이 생기면 기관 담당자가 처리한 뒤 정책을 다
  시 읽도록 맞춰야 합니다.
  [TP4102-06] 높음 · apps/api/src/org/org.service.ts:219
  사업 종료 때 문서 인계를 comment로 기록해 결재 상세에서 ‘의견’으로 표시하고, forId에는 원래 신청자를 넣습니다. 이 필
  드는 대리 처리의 원 담당자를 뜻합니다.
  org.openapi.json:1136에 맞춰 ‘인계’ 이력을 별도로 표현하고 원래 신청자를 보존해야 합니다.
  [TP4102-07] 중간 · apps/api/src/org/org.service.ts:224
  사업 종료는 계정 상태만 stopped로 갱신합니다. 종료 사유가 사업과 감사에는 남지만 계정별 중지 사유로는 남지 않습니다.
  org.openapi.json:1136과 settings.html:809에 맞춰 계정별 중지 사유를 같은 트랜잭션에서 보존해야 합니다.
  [TP4102-08] 중간 · apps/api/src/iam/users.service.ts:478
  높은 역할 부여·담당 확대 요청의 사유가 ‘계정 등록 · 수정’으로 고정돼, 확인자가 실제 부여·겸임 사유를 볼 수 없습니다.
  settings.html:548과 settings.html:552에 맞춰 입력한 사유를 확인 요청과 감사 기록에 남겨야 합니다.
```

판정(조정자): 높음 01 ~ 05 수정 1. 06은 일부 — forId 오용만 수정 1, ‘인계’ act는 마이그레이션이라 201 계약(0038)으로(D-135 · F-1372). 중간 07 · 08은 같은 곳을 고치면 함께(아니면 F-1373 · F-1374).
