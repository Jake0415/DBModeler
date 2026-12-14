# T-P4-207b 리뷰

## 리뷰 1 (gpt-6.2-sol · medium) — 높음 3(01 목업 기준 비차단 → F-1482) → 수정 1
```
• 치명 0 · 높음 3 · 중간 0 · 낮음 0
  • [TP4207b-01] 높음 · apps/api/src/iam/me.service.ts:38 · 만료 위임이 시작 전 위임과 똑같이 ‘예약’으로 표시됩니다. 목업
    은 열린 비활성 행에 ‘예약’을 붙이지만, 계약(packages/api-client/contract/fragments/iam-me.openapi.json:1035)은
    scheduled를 시작 전으로 정의합니다. 만료 작업도 행을 닫지 않습니다(apps/worker/src/jobs/expiry.ts:78). DB 시각으로 만
    료된 행은 current: null로 처리하고, 만료·예약·당일 활성의 기대값을 각각 검증하세요.
  • [TP4207b-02] 높음 · apps/api/src/approvals/approvals.service.ts:405 · 완료된 사전 결재 문서의 외주 참조자는 문서 상세
    에서 같은 이력의 items[].before/after.targetSystem을 원문으로 받습니다. docs/impl/decisions/D-115-p3-rbac-audit.md:16
    의 코드 가림 규칙을 결재 상세 응답에도 적용하세요.
  • [TP4207b-03] 높음 · apps/api/test/integration/p4-202.test.ts:684 · 외주 변경 목록은 대상 행이 빠져도 통과하고, 버전
    XLSX의 가림은 검증하지 않습니다. D-094 §6에 맞춰 목록·CSV·XLSX에서 대상 행을 확인하고, 범위 밖 코드는 가려지며 범위
    안 코드는 유지되는지 단언하세요.
  F-1465의 rules·화면·APL 기대값은 목업 처리 이력과 일치합니다. 기존 ‘최종 승인’ 감사 행은 종류 필터에 남고, 모델 확정 결
  과 알림 문구는 목업 923줄과 일치합니다. 커밋 2fd837f7 정적 리뷰와 git diff --check를 완료했습니다. 시험은 실행하지 않았
  습니다.
```

## 재리뷰 1 (gpt-6.2-sol · medium) — 높음 1(03 일부) · 중간 1(→ F-1485) → 수정 2(+ G4 7회째 g6f11 시험 목업 맞춤)
```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  • TP4207b-02 고침 · 결재 상세의 before·after는 조회 범위 밖 코드만 가립니다. 범위 안 코드와 내부 사용자의 원문은 유지되
    며, 목록·이력·내려받기·알림에서 이번 수정으로 추가된 노출은 코드에서 확인되지 않았습니다.
  • TP4207b-03 일부 · 높음 · apps/api/test/integration/p4-202.test.ts:710 · 목록과 XLSX는 대상 행을 확인합니다. CSV는 대
    상 줄을 먼저 확인하지만, 기존의 전체 CSV 검사도 대상 줄로 좁혀 다른 줄에 RQMS가 노출돼도 통과합니다. 대상 줄 단언을
    유지하면서 외주 CSV 전체의 RQMS 부재 단언을 복원하세요.
  • [TP4207b-R01] 중간(후속) · apps/api/test/integration/p4-202.test.ts:735 · 결재 상세 시험만 실행하면 앞 시험이 문서를
    만들지 않아 404로 실패합니다. 두 시험의 문서 준비를 공통 beforeAll로 옮기세요.
  커밋 5b5331d0을 정적 검토했습니다. 통합 시험은 실행하지 않았습니다.
```

## 재리뷰 2 (gpt-6.2-sol · medium) — 통과
```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과
  • TP4207b-03 고침 · apps/api/test/integration/p4-202.test.ts:716에서 외주 CSV 응답 원문 전체의 RQMS 부재를 검사합니다.
  • g6f11 기대 변경 맞음 · docs/ux/mockups/audit.html:55, docs/ux/mockups/audit.html:82에 따라 kind=appr 목록에서 해당 문
    서의 자기 승인 행이 정확히 한 건이고 사유도 일치하는지 검사합니다. apps/api/test/integration/approvals-
    g6f11.test.ts:204
  커밋 0ece2b7f의 변경분을 검토했습니다. 테스트는 실행하지 않았습니다.
```
