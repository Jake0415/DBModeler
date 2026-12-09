치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**TPG6F14-R1-01 고쳐짐** (`eeab0b1...9de7e36`). 숨김 `oneOf`의 두 분기는 `kind` 열거값이 겹치지 않는다. 두 분기 모두 `kind`와 `name`을 필수로 요구하고 `additionalProperties: false`를 적용하므로 `abbr`는 `word`에서만 허용된다. 보이는 항목 분기는 `doc`에 문자열을 요구하므로 `doc: null`인 항목은 통과할 수 없다. [응답 스키마](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f14/packages/api-client/contract/fragments/dict-check-context.openapi.json:666)

Ajv 시험은 단어 외 5종 각각에서 정상 항목과 `abbr`만 추가한 항목의 수락·거부를 비교한다. 생성 타입 시험에도 숨긴 코드의 `abbr` 거부 검사가 있으며, 200 응답 예시는 허용 필드와 일치한다. [Ajv 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f14/packages/api-client/test/dict-check-context-fragment.test.ts:153) · [생성 타입 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f14/packages/api-client/test/dict-check-context-fragment.test.ts:288)

`git diff --check` 통과. 정적 검토만 수행했으며 시험은 실행하지 않았다.  
**outcome** `succeeded`