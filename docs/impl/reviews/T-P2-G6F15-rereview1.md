치명 0 · 높음 1 · 중간 2 · 낮음 0

**T-P2-G6F15 재리뷰 1 · `failed`**  
`1711d6b...3b72b4b`의 변경 파일 11개를 정적으로 검토했습니다. `git diff --check`는 통과했고 테스트는 실행하지 않았습니다.

- **01 고쳐짐** — `APPR_PART_ACTS`와 `isApprPartAct`가 의견·신청·서버 이력을 제외합니다. 상세·목록·의견 operation·이력 `act`에 참여 규칙이 있고, 의견만으로 볼 수 있었던 계정의 상세 404·목록 제외를 명시합니다. 기존 `attach_final`·`biz_unassigned`는 같은 트랜잭션에 같은 작성자의 승인 행이 있고, `final_unassigned`는 기존 제품 쓰기 경로가 없습니다. `approval.ts:50`, `approvals.openapi.json:200,318,1347,1898`, `approvals.service.ts:469,490`
- **02 고쳐짐** — 작업본·결재 중·확정본 건수와 사용처 기반 경고 유무 모두 호출자 열람 범위로 제한합니다. `approvals.openapi.json:2810`
- **03 고쳐짐** — 다른 신청에 `canUserSeeDoc`을 적용하고, 열람 불가 시 번호만 가리며 막음 판정은 유지합니다. `approvals.openapi.json:2857,2892`
- **04 안 고쳐짐** — 네 가지 반환 조건은 들어갔으나 `no_final`의 정의에 업무 검토자와 최종 승인자의 조합이 없는 경우가 빠졌습니다. `approvals.openapi.json:2309`, `approval-flow.ts:136,172`
- **05 고쳐짐** — 조회 기준과 승인 기준을 나눴습니다. `recheck` 생략이 가능하고, 닫힌 두 분기는 `items` 또는 `model` 하나만 허용합니다. 옛 `ApprovalRecheck`의 소비처는 발견되지 않았습니다. `approvals.openapi.json:2324,3066,3089`
- **06 고쳐짐** — 목록·상세의 모델 `n`은 제출 사본의 살아 있는 엔터티 수이며 사본 없는 옛 문서는 0입니다. `approvals.openapi.json:2086,2187`, `model.html:1524`
- **07 고쳐짐** — `handledAny`는 실제 행위자 기준으로 `APPR_PART_ACTS`의 이력만 셉니다. `approvals.openapi.json:2367`
- **A 고쳐짐** — 목업과 같은 ‘재검사 실패. 승인 취소’를 반환하며, DA·업무 검토 단계 승인 집계에서 모두 제외됩니다. `approval.ts:93`, `access.ts:74,78,84`
- **B 고쳐짐** — `DictUsage`는 G6F11과 같은 11개 필드의 닫힌 객체입니다. `usages`는 최대 50건이며 기존 `usages: []` 응답은 `usageTotal` 없이 유효합니다. `dict.openapi.json:989,1197,1205`

**[TPG6F15-R1-01] 높음 · 04 미해결** — 자기 승인이 허용된 DA의 모델 신청에 `biz` 단계가 있으면, 신청자 외 최종 승인자가 있어도 적격 업무 검토자가 없을 때 `selfApprovalHasFinal`은 `false`입니다. 상세 계약의 문구대로 최종 승인자 유무만 보면 `no_final`이 빠집니다. `no_final`을 `selfApprovalHasFinal(...) === false`로 정의하고 이 조합을 계약 시험에 추가해야 합니다. [상세 스키마](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f15/packages/api-client/contract/fragments/approvals.openapi.json:2309) · [규칙 판정](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f15/packages/rules/src/approval-flow.ts:136)

**참고 2건**

- **[TPG6F15-R1-02] 중간** — 목록 설명의 ‘모든 box에서 빠진다’에 다른 열람 근거가 없다는 전제를 명시하면, 종료 문서의 참조자와 `appr.viewall` 허용 규칙이 더 분명해집니다. `approvals.openapi.json:200`, `access.ts:175`
- **[TPG6F15-R1-03] 중간** — `recheck`의 `oneOf`는 내부 형태를 구분하지만 상위 문서의 `type`과 연결하지 않습니다. 사전 문서에 `recheck.model`만 붙인 응답도 구조상 유효합니다. `approvals.openapi.json:2324`

변경된 스키마는 `openapi.json`과 앱 스키마 사본에서 조각과 일치했습니다. 생성 타입의 `recheck` 유니언, `DictUsage`, `usageTotal` 선택 필드도 확인했습니다.