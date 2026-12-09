치명 1 · 높음 2 · 중간 3 · 낮음 0  
결과 `failed` · `827fb36...25f6a60`

[TPG6F14-01] 치명 · [dict-check-context.openapi.json:633](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f14/packages/api-client/contract/fragments/dict-check-context.openapi.json:633)  
**문제** — `doc: null`이어도 같은 `item` 스키마를 써서 열람 불가 문서의 항목 키, 신청 설명, 코드값과 의미, 대상 시스템을 반환할 수 있다.  
**근거** — 설계 §13.2는 결재 중 문서의 열람을 신청자와 결재선으로 제한한다. `dict-check.ts:211,319`의 충돌·분해에는 `kind`, `name`, 신규 단어의 `abbr`만 필요하다.  
**제안** — `doc: null` 항목의 필드를 허용 목록으로 제한하고, 결재 원문과 내부 필드 `scopeRaw`가 응답에 포함되면 실패하는 조각 시험을 추가한다.

[TPG6F14-02] 높음 · [dict-check-context.openapi.json:530](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f14/packages/api-client/contract/fragments/dict-check-context.openapi.json:530)  
**문제** — 이름 입력이 없는 GET에서 기존 빌더를 그대로 호출하면 결재 중 신규 단어만 조회된다. 용어·도메인·코드 등의 결재 중 항목이 빠져 화면에서 해당 충돌을 표시할 수 없다.  
**근거** — T-P2-G6F14 범위 1은 결재 중 항목을 요구한다. `dict-check.ctx.ts:145,187`은 검사할 이름이 없으면 `kind = 'word'`로 제한한다.  
**제안** — GET용 조회 조건에 이름 없이 결재 중 신규 항목을 읽는 경로를 명시하고, 단어 외 항목을 포함한 사례를 고정한다.

[TPG6F14-03] 높음 · [dict-check-context.openapi.json:16](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f14/packages/api-client/contract/fragments/dict-check-context.openapi.json:16)  
**문제** — 계약대로 전체 `open`을 `checkItem`에 직접 넘기면, 같은 이름의 다른 종류 항목에서 신청번호를 골라 잘못된 충돌 안내를 표시할 수 있다.  
**근거** — T-P2-202b의 F-362는 충돌 확인과 신청번호 선택에 같은 종류 조건을 요구한다. `dict-check.ts:319–320`은 충돌을 확인할 때만 종류를 보고, 서버는 `dict-check.ctx.ts:216,292`에서 사전 필터링한다.  
**제안** — 화면에서도 검사 항목의 종류별로 `open`을 구성하도록 계약에 명시하고, 이름이 같은 두 종류가 섞인 사례에서 문구까지 확인한다.

[TPG6F14-04] 중간 · [dict-check-context.openapi.json:600](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f14/packages/api-client/contract/fragments/dict-check-context.openapi.json:600)  
**문제** — 응답 설명은 삭제 보관 항목도 반환한다고 명시하지만 기존 빌더의 원천에는 `archived` 상태가 없다.  
**근거** — `schema-dict.ts:86`은 `active`와 `retired`만 허용하고, `apply.sql.ts:117`은 삭제를 `retired`로 반영한다.  
**제안** — 현재 저장 상태에 맞춰 반환 범위를 명시한다.

[TPG6F14-05] 중간 · [dict-check-context-fragment.test.ts:152](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f14/packages/api-client/test/dict-check-context-fragment.test.ts:152)  
**문제** — 양방향 대입 시험은 중첩된 선택 필드가 빠져도 통과한다. 예를 들어 `DictCheckCtxItem.desc`를 스키마에서 빼도 생성 타입 검사와 현재 표본 검증은 이를 잡지 못한다.  
**근거** — `CheckItem.desc`는 선택 필드이고, 160행의 키 비교는 최상위 본문만 검사한다.  
**제안** — 공개 응답에 합의한 중첩 필드의 키 집합과 필수 여부를 각각 검증한다.

[TPG6F14-06] 중간 · [dict-check-context.openapi.json:399](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f14/packages/api-client/contract/fragments/dict-check-context.openapi.json:399)  
**문제** — 계약은 `304`에서 직전 문맥을 재사용하도록 하지만, 현재 공통 클라이언트에 전달된 본문 없는 `304`는 오류 경로로 들어간다.  
**근거** — T-P2-G6F14 범위 1의 재사용 동작과 `packages/api-client/src/fetch.ts:116–118`의 `res.ok` 분기.  
**제안** — 후속 화면 연결에서 `304`를 문맥 재사용으로 처리하는 경로를 명시하고 검증한다.

`git diff --check` 통과. 요청 범위에 따라 테스트는 실행하지 않았다.