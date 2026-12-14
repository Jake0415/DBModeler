# T-P4-205 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 26d66fc4) — 높음 4(01은 domain 계약 → F-1439, 02 ~ 04 → 수정 1) · 중간 1 → F-1440
```
• 치명 0 · 높음 4 · 중간 1 · 낮음 0
  • [TP4205-01] 높음 · apps/web/src/pages/approvals/DocPanel.tsx:699 · 실제 서버 응답으로 DA 반려 (대리 — 시험 DA)가
    표시됩니다. 목업과 BH-approvals-124의 반려 (대리 — 시험 DA)에 맞추고, E2E에서 DA 를 허용하는 정규식을 정확한 문자
    열 단언으로 바꾸세요. 단위 시험에도 실제 서버 라벨을 넣으세요. 근거 docs/ux/mockups/approvals.html:940.
  • [TP4205-02] 높음 · e2e/behaviors/p4-205-approvals-deleg.spec.ts:123 · BH-approvals-033 태그가 붙은 시험은 대리인
    자신의 신청과 대리인이 1단계 승인한 최종 단계 문서가 대기함에서 제외되는지 확인하지 않습니다. 두 제외 사례를 추가
    하고, 임시 비밀번호 대리인 지정 거절은 정확한 상태와 사유를 확인하세요. 근거 docs/impl/trace/behaviors/
    approvals.json:452.
  • [TP4205-03] 높음 · e2e/behaviors/p4-205-approvals-deleg.spec.ts:210 · 감리 시험의 거절 대상은 ERP의 결재 중 문서이
    고, 허용 대상은 기관 공통 사전 문서입니다. 감리 범위 밖의 완료 모델 문서가 노출되어도 통과합니다. 범위 안팎의 완료
    모델 문서를 비교하고, 범위 밖 응답이 없는 문서와 같은 404 상태와 본문을 반환하는지 확인하세요. 근거 docs/ux/29-
    rbac-r2.md:76, docs/ux/mockups/approvals.html:695.
  • [TP4205-04] 높음 · e2e/behaviors/p4-205-approvals-deleg.spec.ts:199 · 다른 사유의 일반 403도 같은 역할 오류 문구를
    만들므로 BH-approvals-111 시험을 통과할 수 있습니다. 실제 승인 응답의 403과 detail.reason === 'not_delegated', 처
    리 전후 단계·리비전·이력 일치를 단언하세요. 근거 docs/impl/specs/T-P4-202-fix2-cont.md:45.
  • [TP4205-05] 중간 · e2e/behaviors/p4-205-approvals-deleg.spec.ts:18 · serial과 공유 데이터 때문에 앞 시험의 문구 단
    언 하나가 실패하면 뒤의 위임 종료·감리 시험도 건너뜁니다. 각 시험이 필요한 데이터를 자체 준비하고 단독 실행되게 하
    세요. 근거 docs/impl/decisions/D-094-p3-coverage-fill.md:14.
  커밋 26d66fc4를 정적 검토했습니다. git diff --check는 통과했고 테스트는 실행하지 않았습니다.
```

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 6229c2e6) — 통과(지적 0)
```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
  • TP4205-02 고침. 대리인 본인의 신청과 대리인이 1단계 승인한 문서가 대기함에서 빠지는지 대조 문서와 함께 확인합니다.
    임시 비밀번호 계정의 위임 지정은 409 CONFLICT_STATE와 not_candidate를 검증합니다. (e2e/behaviors/p4-205-approvals-
    deleg.spec.ts:128, 337)
  • TP4205-03 고침. 감리 범위 안의 완료 문서는 읽기 전용으로 열리고, 범위 밖의 완료 문서는 없는 문서와 같은 404를 반환
    하며 문서 번호를 제외한 응답 본문도 일치하는지 검증합니다. (e2e/behaviors/p4-205-approvals-deleg.spec.ts:268)
  • TP4205-04 고침. 화면이 보낸 실제 승인 요청의 403 FORBIDDEN과 not_delegated, 요청 전후 단계·리비전·이력 개수의 일치
    를 검증합니다. (e2e/behaviors/p4-205-approvals-deleg.spec.ts:218)
  시험 데이터는 API로 준비합니다. F-1439의 서버 문구 단언을 확인했습니다. 6229c2e6의 git diff --check는 통과했고 테스
  트는 재실행하지 않았습니다.
```
