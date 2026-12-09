치명 0 · 높음 0 · 중간 0 · 낮음 1

T-P2-G6F03 재리뷰 5 · `047363c...e54b006` · 결과 `succeeded`

**TPG6F03-R4-01 — 고쳐짐.**

- 다시 신청 조회는 시작할 때 `lateGuard`로 계정 epoch를 잡고, 응답을 반영하기 전에 확인합니다. 확인부터 반영까지 `await`가 없고, 버린 응답은 바구니·초안·띠·알림·주소를 건드리기 전에 반환합니다. epoch 비교는 `lateGuard` 한 곳에 있습니다. [DictionaryPage.tsx:177](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/DictionaryPage.tsx:177) · [late.ts:10](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/late.ts:10)
- `rq`를 만드는 8곳 모두 `by`를 넣습니다. 일괄 [변경 담기]는 상세 조회가 끝나도 호출 당시 렌더의 `me.id`를 사용합니다. 패널은 첫 렌더부터 `by`가 다른 값의 `chg`·`copy`·`name`·`redo`를 빼고, 계정별 `key`로 내부 상태를 분리합니다. [DictionaryPage.tsx:586](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/DictionaryPage.tsx:586) · [RequestPanel.tsx:103](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/RequestPanel.tsx:103) · [RequestPanel.tsx:1427](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/RequestPanel.tsx:1427)
- 첫 렌더는 `SessionGate`가 확인한 계정을 사용합니다. `?req`·`?basket`의 폼 종류와 바구니 표시 옵션은 계정이 달라도 유지됩니다. 같은 계정의 다시 신청·변경 담기·복사에서 `by` 불일치로 값이 빠지는 경로는 발견하지 못했습니다. [SessionGate.tsx:135](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/session/SessionGate.tsx:135) · [DictionaryPage.tsx:146](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/DictionaryPage.tsx:146)

신규 시험 11건 중 화면 시험은 실제 `DictionaryPage`를 띄우고 `/auth/me` 응답으로 계정을 바꿉니다. 관찰기는 `document.body`에서 새로 붙는 `#pn-request`와 그 내부 변경을 확인합니다. fix7의 3건도 동일 계정의 값 보존, 다른 계정의 값 제거, 주소 옵션 보존을 그대로 단언합니다. [dict-request-fix8.test.ts:83](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/test/dict-request-fix8.test.ts:83) · [dict-request-fix7.test.ts:297](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/test/dict-request-fix7.test.ts:297)

**참고 1건**

**[TPG6F03-R5-01] 낮음 · 관찰기의 입력값 확인 범위.** 관찰기는 콜백 시점의 `input.value`를 읽으므로 그 전에 같은 입력값이 설정됐다가 지워지면 놓칠 수 있습니다. 수정 5 지시서 17행의 ‘렌더마다 확인’을 엄밀히 검증하려면 각 DOM 커밋 직후 값을 기록하는 단언이 필요합니다. [dict-request-fix8.test.ts:107](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/test/dict-request-fix8.test.ts:107)

`047363c...e54b006`을 정적으로 검토했고 `git diff --check`는 종료 코드 0이었습니다. 시험은 실행하지 않았습니다.