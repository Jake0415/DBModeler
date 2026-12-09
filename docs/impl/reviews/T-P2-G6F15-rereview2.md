치명 0 · 높음 0 · 중간 1 · 낮음 0

- **TPG6F15-R2-01 · R1-01 고쳐짐.** `no_final` 설명은 업무 검토 단계 유무에 따른 `selfApprovalHasFinal` 판정과 일치합니다. 계약 시험은 적격 업무 검토자가 없는 경우와 그 검토자만 최종 승인 후보인 경우에 함수를 직접 호출해 `false`를 검증합니다. `approvals.openapi.json:2308`, `approval-flow.ts:136–148`, `g6f15-contract.test.ts:539–558`
- **TPG6F15-R2-02 · R1-02 고쳐짐.** 계약 조각에 다른 열람 근거가 없을 때만 목록에서 제외된다고 명시했습니다. `approvals.openapi.json:200`
- **TPG6F15-R2-03 · R1-03 고쳐짐.** `dict`는 `ApprovalRecheckDict`, `model`은 `ApprovalRecheckModelDoc`만 반환한다고 명시했습니다. `approvals.openapi.json:2333`
- **TPG6F15-R2-04 · 참고(중간).** 목록·상세 API의 설명은 `approvals-contract.ts:1350,1407`과 생성 `openapi.json:9476,10106`에 이전 문구로 남아 있습니다. `059227a`에도 있던 불일치입니다.

필드·타입·필수 여부·enum·`oneOf`에 변경이 없으며, `approveBlock`과 `recheck` 설명은 생성물 3개에서 조각과 일치합니다. `git diff --check`는 통과했고, 시험은 실행하지 않았습니다.

**outcome `succeeded`**