# T-P3-007 리뷰 (gpt-6.2-sol · medium, 대상 de0ff219)

치명 0 · 높음 2 · 중간 5 · 낮음 0

- **TP3007-01 · 높음 · `packages/rules/src/dict-check.ts:427`** 문제 — 변경 신청에서 기존 `system` 범위를 다시 보내고 대상 시스템을 생략하면 `checkItem`은 막지만, `finalDictScope`는 기존 대상을 유지해 통과합니다. 근거 — T-P3-007 §할 일 2의 신청·반영 판정 일치. 제안 — 두 경로 모두 원본과 변경값을 `finalDictScope`에 전달하고 다섯 종류의 부분 변경을 검증하세요.
- **TP3007-02 · 높음 · `packages/api-client/contract/fragments/dict.openapi.json:1474`** 문제 — `usageSplit.work`를 업무 영역 수로 정의해 한 영역에서 두 컬럼이 용어를 쓰면 1곳으로 집계됩니다. 근거 — F-802와 `app.js:686–689`는 작업본의 사용 컬럼마다 한 곳을 셉니다. 제안 — 계약의 단위를 컬럼 수로 수정하고 같은 영역의 두 컬럼을 검증하세요.
- **TP3007-03 · 중간 · `packages/api-client/contract/fragments/dict.openapi.json:130`** 문제 — 계약상 `fcha`는 1 이상 정수지만 파서는 9자리까지만 받습니다. `disc`도 파서는 빈 값을 생략으로 처리하지만 계약은 `0`·`1` 외 값을 거절한다고 적습니다. 근거 — F-305·F-819와 `dict-search.ts:335–370`. 제안 — 허용 범위와 빈 값 규칙을 계약과 파서에서 일치시키세요.
- **TP3007-04 · 중간 · `packages/api-client/contract/fragments/dict.openapi.json:1273`** 문제 — `history`의 필수 키와 타입은 현재 응답에 맞지만, 계약은 `after`를 신청 값으로 설명합니다. 서버는 실제 반영 행의 스냅샷을 저장하므로 바뀌지 않은 칸도 포함됩니다. 근거 — F-823과 `apply.service.ts:118–123`. 제안 — 반영 전후 스냅샷의 의미와 빈 문자열·`null`·키 부재의 차이를 기술하세요.
- **TP3007-05 · 중간 · `packages/api-client/src/fetch.ts:134`** 문제 — 공개 `request`에 쿼리 문자열이 포함된 로그인·로그아웃 URL을 전달하면 경로 완전 일치 판정에서 제외되지 않아 공급 함수의 행위자 헤더가 붙습니다. 근거 — F-839와 `actor.ts:80–88`. 제안 — 요청의 경로 부분으로 제외 여부를 판단하고 공개 `request` 경로도 검증하세요.
- **TP3007-06 · 중간 · `packages/api-client/contract/fragments/dict-changes.openapi.json:353`** 문제 — `judgeActor`는 배열과 쉼표 결합형을 거절하지만 OpenAPI의 `ActorId` 패턴은 쉼표를 허용합니다. 근거 — F-840의 계약·시험 요구. 제안 — 공통 헤더 정의에 쉼표 금지와 복수 값의 409 응답을 명시하세요.
- **TP3007-07 · 중간 · `packages/api-client/contract/fragments/approvals.openapi.json:2444`** 문제 — 0022가 사전 문서의 `check_ver`를 추가했지만, `rulesVerAtSubmit` 계약은 저장 칸이 없어 P4까지 생략한다고 명시합니다. 근거 — F-693과 BH-approvals-081. 제안 — 기존 선택 칸에 사전 문서의 값 출처와 기록이 없는 행의 응답을 정의하세요.

결과 `failed` · `de0ff219` 정적 검토. 0022의 기존 행 기본값과 제약, snapshot·journal, 기존 `FIELDS`의 키·타입 보존, 공백 집합, C14의 409 키 확인, 기존 시험 3곳의 변경 근거를 확인했습니다. 시험은 실행하지 않았습니다.

### 조정자 판정
- TP3007-01 · 02 높음 막음 → 수정 1. 03 · 04 → F-934 · F-935(T-P3-008), 05 ~ 07 → F-936 ~ F-938(계약 담당 다음 차례 004).

## 재리뷰 1 (gpt-6.2-sol · medium, de0ff219..dfc0ec12)

치명 0 · 높음 1 · 중간 0 · 낮음 0

- **TP3007-R1-01 · 높음 · `packages/rules/src/dict-check.ts:438` · TP3007-01 남음.** 서버는 원본과 변경값을 합친 뒤 `orig` 없이 `checkItem`을 호출하고, 클라이언트도 `orig`를 넘기지 않습니다(`dict-check.ctx.ts:344,353`, `request/check.ts:86`). 기존 시스템 전용 코드의 대상을 `null`로 비우면 수정 전에는 신청에서 막혔지만, 수정 후에는 범위 검사를 건너뜁니다.
- **근거·제안** — 수정 지시서 §1과 기존 통합시험 `apps/api/test/integration/approvals-apply.test.ts:610`은 신청 단계에서 400을 요구합니다. 최종 승인에서 409와 재검사 실패 토스트·이력이 표시되어 결재자가 반려해야 하므로 신청 단계 검증을 대신할 수 없습니다. 대상 생략과 명시적 비움을 보존해 원본과 변경값을 공통 판정에 전달하세요.
- **시험 검토** — `dict-p3-007.test.ts:65`의 9사례는 원본을 주입한 규칙 함수의 판정 일치를 확인합니다. 실제 호출 경로와 대상 `null`은 다루지 않습니다.
- **TP3007-02 고쳐짐** — `dict.openapi.json:1474`와 `dict-usage.ts:13`은 목업 `app.js:686–689`처럼 작업본의 사용 컬럼을 각각 세며, 같은 영역의 두 컬럼이 2로 집계되는 단언이 있습니다.
- **followup 후보** — `apply-recheck.ts:108`의 기존 `finalCodeScope`는 `common` 전환 시 대상 칸을 생략하면 원본 대상을 유지합니다. `finalDictScope`는 이 경우 대상을 비웁니다.
- **outcome `failed`** · 지정 diff와 호출 경로를 정적으로 검토했습니다. 시험은 실행하지 않았습니다.

### 조정자 판정
- R1-01 높음(TP3007-01 남음 + 이번 수정이 만든 회귀) → 수정 2. 서버 · 클라이언트가 orig를 넘기는 호출 경로는 계약 범위 밖 → T-P3-008(넘길 것). followup 후보(finalCodeScope ↔ finalDictScope common 전환 때 대상 생략 차이) → F-952.

## 재리뷰 2 (gpt-6.2-sol · medium, dfc0ec12..51144322)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**TP3007-R1-01 고쳐짐.** `orig`가 있으면 원본과 변경값을 공통 규칙으로 판정하고, 없으면 수정 전 판정을 유지합니다. 단위 시험은 시스템 전용 범위에서 대상 생략(`undefined`)과 명시적 비움(`''`, `null`)을 구분하는 경우를 다룹니다. [dict-check.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-007/packages/rules/src/dict-check.ts:436) · [dict-p3-007.test.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-007/packages/rules/test/dict-p3-007.test.ts:95)

`TP2203b-R1-03`의 신청 단계 400 판정 경로가 복구된 것을 코드로 확인했습니다. 시험은 실행하지 않았습니다. **outcome `succeeded`**. [approvals-apply.test.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-007/apps/api/test/integration/approvals-apply.test.ts:610)

### 조정자 판정
- 통과 → T-P3-008을 007 브랜치 위에서 시작, 007 · 008 함께 병합(apps/api 계약 사본 대조 시험 때문).
