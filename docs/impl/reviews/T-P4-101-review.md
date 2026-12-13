# T-P4-101 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 6c2a100f) — 치명 0 · 높음 4 · 중간 3 · 낮음 0

(리뷰어 화면 앞부분이 잘려 01 · 02는 다시 받아 적음. 요지.)

- [TP4101-01] 높음 · packages/api-client/contract/fragments/org.openapi.json:1807 — 확인 직전에 시작 값이 바뀌면 지시서(T-P4-101.md:18)는 409 CONFLICT_STATE인데 계약은 200 + applied:false. stale 상태 · 감사 기록 저장 뒤 409 CONFLICT_STATE로 계약 · 시험을 맞출 것.
- [TP4101-02] 높음 · org.openapi.json:3294 — 이름 · 부서 수정 요청 A가 끝난 뒤 새 요청 B가 생기면 둘 다 초기 rev 1이라 A를 띄운 화면에서 B를 취소할 수 있음. F11-05(docs/ux/review/customer-feedback-1201/10-fb11-contract.md:30)대로 요청 식별자 + rev를 함께 검증하고, 이전 화면 취소에도 새 요청이 남는지 시험.
- [TP4101-03] 높음 · rules/org.ts:41 · approvals.openapi.json:1689 · 3270 — approvalsUpdatePolicy가 policyLoosening(지금 정책, 본문)을 부르는데 본문에 finalModel이 없어 Object.keys(after.finalModel)에서 실패. 지금 정책에 본문의 finalDict · selfAppr만 덮어쓴 뒤 판정하고 시스템별 최종 승인 설정이 보존되는지 확인.
- [TP4101-04] 높음 · packages/api-client/test/catalog-fragment.test.ts:133 — SystemUpdate 동등성 단언을 not.toEqual로 바꿔 앱 문서에서 기존 칸이 빠지거나 스키마가 없어져도 통과(D-094 §6 위반). 앞서 반영한 why · finalModel.description 차이만 명시하고 나머지는 정확히 비교.
- [TP4101-05] 중간 · packages/db/rollback/0036-down.sql:6 — '마지막이 0036' 선행 조건을 확인하지 않아 후속 마이그레이션 적용 DB에서 이력까지 지울 수 있음. 0036의 타임스탬프 · 해시를 확인하고 다르면 중단.
- [TP4101-06] 중간 · org.openapi.json:732 · p4-101-contract.test.ts:80 — If-Match 필수 4 operation(사업 기간 수정 · 관리 변경 확인 · 관리 변경 취소 · 내 이름 · 부서 요청 취소)의 x-errors에 400 VALIDATION_REQUIRED_INPUT(field If-Match) 빠짐(05-api-contract.md:30).
- [TP4101-07] 중간 · packages/domain/src/dict-batch.ts:485 — 재검사 막힌 항목 · 오류 행이 200건을 넘으면 토스트가 잘린 배열 길이로 적게 셈(BH-excel-import-123). 항목은 count, 행은 전체 수 칸을 따로.
- 확인된 것: 새 operation 18개의 권한 id · 세션 전용 4개 허용 목록 일치, git diff --check 통과.

- 조정자 판정: 막는 실패 4(01 ~ 04) → 수정 1. 05 ~ 07(중간)은 같은 계약 파일이라 함께 고친다(계약 작업을 두 번 띄우지 않기 위해 — 재리뷰에서 고침 확인). [D-130](../decisions/D-130-p4-101-questions.md).

## 재리뷰 1 — 통과 (gpt-6.2-sol · medium, 커밋 7e04495d)

```
• 치명 0 · 높음 0 · 중간 2 · 낮음 0
  • TP4101-01 고침 — 확인 직전에 시작 값이 바뀌면 stale 상태와 감사 기록을 커밋한 뒤 409 CONFLICT_STATE를 반환하도록 계약
    과 상태 전이 규칙을 맞췄습니다. packages/api-client/contract/fragments/org.openapi.json:1829, packages/rules/src/
    org.ts:184
  • TP4101-02 고침 — 계약은 세션 사용자 자신의 대기 요청을 조회한 뒤 requestId와 If-Match를 비교합니다. 이전 요청 A와 새
    요청 B의 rev가 같아도 취소를 거부합니다. 타인 소유 ID와 존재하지 않는 ID는 같은 불일치로 처리됩니다. packages/api-
    client/contract/fragments/org.openapi.json:3349, packages/rules/test/p4-101-org.test.ts:148
  • TP4101-03 고침 — finalDict와 selfAppr를 현재 정책에 덮어써 완화를 판정합니다. 기존 시스템별 최종 승인 설정의 효력을
    보존하며, 사전 최종 승인 해제와 자기 승인 허용을 모두 확인 대상으로 잡습니다. packages/rules/src/org.ts:56, packages/
    rules/test/p4-101-org.test.ts:137
  • TP4101-04 고침 — SystemUpdate에서 합의한 두 차이만 제거하고 나머지를 toEqual로 비교합니다. ScopeDeniedDetail도 정확
    비교에 포함됩니다. packages/api-client/test/catalog-fragment.test.ts:115, packages/api-client/test/catalog-
    fragment.test.ts:141
  • TP4101-05 고침 — 파괴적 DDL 전에 마지막 이력의 시각과 해시를 확인합니다. 두 값은 0036 저널과 SQL 파일의 실제 SHA-256
    에 일치합니다. packages/db/rollback/0036-down.sql:15, packages/db/migrations/meta/_journal.json:260
  • TP4101-06 고침 — 누락된 4개 작업에 오류를 추가했고, 시험은 If-Match가 필요한 7개 작업의 x-errors와 400 예시를 모두 검
    사합니다. packages/api-client/test/p4-101-contract.test.ts:96
  • TP4101-07 일부 · 중간 — 응답 스키마와 토스트 함수는 전체 수 count와 rowCount를 사용합니다. 제출 작업 설명에는 여전히
    dictBatchRecheckToast(items, rows.length)가 남아 있습니다. 이 호출은 새 함수 시그니처와 맞지 않으며, 200행을 넘으면
    전체 행 수를 전달할 수 없습니다. 작업 설명도 새 응답 모양과 호출 방식에 맞춰야 합니다. packages/api-client/contract/
    fragments/dict-batch.openapi.json:1896, packages/domain/src/dict-batch.ts:500
  [TP4101-R11] 중간 · 후속 · packages/db/test/integration/p4-101-org.integration.ts:51 — 시험 준비 단계가 전체 마이그레이
  션을 적용하므로 0037이 추가되면 0036 롤백 성공 단언이 실패합니다. 정상 롤백을 검증하는 DB는 0036까지만 적용하도록 고정
  하면 됩니다. packages/db/test/integration/p4-101-org.integration.ts:153
  관련 Vitest 4파일 60건과 git diff --check가 통과했습니다. DB 통합 시험은 실행하지 않았습니다.
```

- 조정자 판정: 통과 → 병합. 07 일부(중간 — 계약 설명 문구의 옛 호출) → T-P4-002b에서 설명 문구만 고침(F-1353). R11(중간) → F-1354(0037을 만드는 작업이 먼저 고침).
