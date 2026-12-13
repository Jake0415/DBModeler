# T-P4-202 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 c93fd97f)
```
• 치명 1 · 높음 3 · 중간 1 · 낮음 0
  • [TP4202-01] 치명 · apps/api/src/audit/scope.ts:34 · 감리에게 담당 밖 시스템의 승인 완료 문서 감사 기록이 노출됩니다.
    결재 서비스는 감사 행의 sysCode를 null로 저장하고, 필터는 이를 기관 전체 기록으로 허용합니다. D-144 ⑤와 audit.html:55
    에 맞춰 연결된 문서의 시스템으로 범위를 판정하고, 실제 결재 API가 생성한 감사 행으로 회귀를 검증하세요.
  • [TP4202-02] 높음 · apps/api/src/approvals/approvals.service.ts:951 · 대리 결재가 읽은 위임과 원 담당자 자격을 결재 커
    밋까지 보호하지 않습니다. 위임 종료나 원 담당자 자격 변경이 먼저 커밋돼도 대리 결재가 이전 판정으로 저장될 수 있습니
    다. 29-rbac-r2.md:88에 맞춰 위임 종료·자격 변경과 결재가 같은 잠금 규칙을 사용하게 하고, 잠금 뒤 재판정하세요.
  • [TP4202-03] 높음 · apps/api/src/approvals/approvals.service.ts:955 · 위임 종료로 열람 자격도 사라지면 대리 처리 요청
    이 업무 거절 판정 전에 404로 끝납니다. T-P4-202 지시와 BH-approvals-111이 요구한 403과 거절 사유를 검증해야 합니다.
    일반 문서의 존재 숨김을 유지하면서 대리 처리 거절을 구분하고, p4-202.test.ts:204의 넓은 상태 코드 단언을 정확한 403·
    사유·상태 불변 단언으로 바꾸세요.
  • [TP4202-04] 높음 · apps/api/src/audit/audit-log.controller.ts:24 · T-P4-202에 배정된 감사 내보내기 API가 빠져 있습니
    다. p4-task-list.md:78과 F-195에 따라 계약을 연결하고, 목록과 같은 범위·필터로 내보내며, 내보내기 자체도 감사에 남기
    세요.
  • [TP4202-05] 중간 · packages/api-client/test/dict-fragment.test.ts:49 · 허용 목록 검사에 추가한 정규식이 D-147의 IAM
    operation
    operation 5개를 넘어 임의의 iamGetMy…, iamSetMy…, iamEndMy… 이름까지 허용합니다. 승인된 이름 5개를 명시해 기존 검사의
    범위를 유지하세요.
  커밋 c93fd97f만 정적 리뷰했습니다. git diff --check는 통과했고 테스트는 실행하지 않았습니다.
```
