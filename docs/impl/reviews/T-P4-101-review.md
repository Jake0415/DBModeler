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
