치명 1 · 높음 0 · 중간 1 · 낮음 0

T-P2-G6F03 재리뷰 4 · `a8d1e43...047363c` · 결과 `failed`

**TPG6F03-R3-01 안 고쳐짐 — 덧붙임 기준.** 원 지적의 [고치기] 응답 처리는 고쳐졌습니다. `addRun` · `chgRun` · `editRow` 모두 `lateGuard`에서 요청 시작 시점의 계정 epoch를 잡고 반영 전에 비교합니다. 별도의 epoch·생존 비교는 남아 있지 않습니다. 담기·변경 반영 잠금은 `finally`에서 풀리고, [고치기]는 진행 상태를 만들지 않습니다. [late.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/late.ts:9) · [RequestPanel.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/RequestPanel.tsx:253)

**[TPG6F03-R4-01] 치명 · [RequestPanel.tsx:1424](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/RequestPanel.tsx:1424)**  
패널이 열기 값의 소유자를 렌더 시점의 계정으로 기록합니다. 앞 계정에서 시작한 다시 신청 조회가 계정 전환 뒤 끝나면, 조회 콜백은 시작 당시 계정으로 문서를 검사하고 새 nonce를 발급합니다. 패널은 그 열기를 현재 계정의 것으로 받아 첫 렌더부터 앞 계정의 문서 번호와 반려 의견을 표시합니다. 이미 열려 있던 경우에도 사전 조회만 가능한 계정을 거쳐 패널이 내려가면, 다음 신청 가능 계정에서 상위 화면에 남은 `rq`를 자기 것으로 받아들입니다. [다시 신청 응답](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/DictionaryPage.tsx:199) · [패널 마운트 조건](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/DictionaryPage.tsx:1006) · [띠 렌더링](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/RequestPanel.tsx:883)  
수정 4 덧붙임과 D-056에 맞춰 열기 값에 생성 계정을 함께 저장하고, 다시 신청 응답은 요청을 시작한 계정 epoch가 유지될 때만 반영해야 합니다. [수정 4 덧붙임](D:/project/DBModeler/docs/impl/specs/T-P2-G6F03-fix4b.md:6) · [D-056 결정](D:/project/DBModeler/docs/impl/decisions/D-056-p2-407f-identity-change-cache.md:11)

**[TPG6F03-R4-02] 중간 · 참고 · [dict-request-fix7.test.ts:298](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/test/dict-request-fix7.test.ts:298)**  
14건에 실제 결과 단언이 있습니다. 다만 다시 신청 띠 시험은 소유 여부를 직접 넘겨 필터만 확인하므로, 소유자 판정이나 패널 재마운트에서 생기는 노출은 잡지 못합니다. 바뀐 두 끝 단언은 변경된 동작에 맞습니다. 변경 반영 시험은 이전 폼이 닫히고 추가 요청이 없음을, 새 항목 시험은 새 계정이 자기 값을 입력해 자기 바구니에만 담을 수 있음을 확인합니다. [변경 반영 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/test/dict-request-fix7.test.ts:143) · [새 항목 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/test/dict-request-fix7.test.ts:164)

일반 닫기는 `rq`를 비웁니다. 같은 열기에서 패널이 유지되면 nonce의 소유자도 유지되어 A로 돌아왔을 때 A의 열기 값만 다시 적용됩니다. 같은 계정의 `/auth/me` 재확인에서는 key가 유지되고, 바구니와 초안은 각각 계정별로 읽습니다.

지정 diff를 정적으로 검토했고 `git diff --check`는 종료 코드 0이었습니다. 시험은 실행하지 않았습니다.