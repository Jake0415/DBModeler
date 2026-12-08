치명 1 · 높음 0 · 중간 1 · 낮음 1

T-P2-G6F14 재리뷰 1 · `25f6a60...eeab0b1` · 결과 `failed`

| 이전 지적 | 판정 | 근거 |
|---|---|---|
| TPG6F14-01 | 안 고쳐짐 | `oneOf`의 두 분기는 `doc`의 문자열과 `null`로 분리된다. 숨김 항목의 추가 필드와 보이는 항목의 `scopeRaw`를 거부하는 시험도 있다. 다만 숨김 항목의 `abbr`가 신규 단어 외 종류에도 허용된다. |
| TPG6F14-02 | 고쳐짐 | GET은 결재 중 모든 종류의 신규 항목을 포함한다고 명시한다. 응답 예시와 시험에 단어 외 항목을 고정했고, 도메인 충돌 문구도 검증한다. |
| TPG6F14-03 | 고쳐짐 | `openForKind`는 서버 `openFor`와 같은 순서로 같은 종류를 고르고, 용어·엔터티 용어에는 신규 단어를 뒤에 붙인다. 같은 이름의 두 종류가 섞인 시험에서 신청번호와 번호 없는 문구를 검증한다. |

**막는 지적**

- **[TPG6F14-R1-01] 치명** · 숨김 항목 스키마는 코드나 용어의 `abbr`도 허용해 열람할 수 없는 신청의 영문 코드명이나 약어가 응답 계약을 통과한다. 수정 지시서 01은 분해에 쓰는 신규 단어에만 `abbr`를 허용한다. 스키마에서 `kind: word`일 때만 `abbr`를 허용하고 다른 종류에서 거부하는 시험을 추가한다. [스키마](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f14/packages/api-client/contract/fragments/dict-check-context.openapi.json:713) · [수정 지시서](/D:/project/DBModeler/docs/impl/specs/T-P2-G6F14-fix1.md:7)

**참고**

- **[TPG6F14-R1-02] 중간** · 서버는 동일한 필터를 자체 `openFor`로 유지한다. 수정 지시서 03에서 요구한 공용 함수 사용은 남아 있다. [서버 검사 호출](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f14/apps/api/src/dict/dict-check.ctx.ts:292)
- **[TPG6F14-R1-03] 낮음** · 계약은 도메인분류(`class`)도 포함하지만, 배열 예시를 고정하는 시험은 나머지 다섯 종류만 검사한다. [예시 검증](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f14/packages/api-client/test/dict-check-context-fragment.test.ts:175)

`git diff --check` 통과. 시험은 소스만 검토했으며 실행하지 않았다.