치명 0 · 높음 4 · 중간 0 · 낮음 0

T-P2-504 재리뷰 5 · `5b0a0fa...b9066af` · outcome `failed`

- **TP2504-01 · 안 고침.** `apply_term` 제안 용어 A → B는 처음 미리보기에서 최신 값을 보내고, 적용 창을 연 뒤 바뀌면 전송을 멈춥니다. 신청 문서 조회와 최종 신청·적용에는 아래 문제가 남습니다.
- **TP2504-R2-01 · 고침 확인.** 신청 전 미리보기에서 `gone`으로 확인된 일반 적용 행은 신청 후 재미리보기와 적용에서 모두 제외됩니다. 테스트가 두 요청의 행 ID와 결과의 제외 사유를 단언합니다. [flow.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/test/standardize/flow.test.ts:425)
- **TP2504-R4-01 · 고침 확인.** 실제 삭제로 0건이 된 처음 미리보기와 409 자동 재미리보기는 요청을 생략하고 행 이름과 삭제 사유를 표시합니다. 두 테스트가 요청 횟수와 알림 문구를 단언합니다. [page.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/test/standardize/page.test.ts:870)

**[TP2504-R5-01] 높음 · StandardizePage.tsx:309**  
문제 · `wait_term` 문서 조회 중 제안 용어가 A → B로 바뀌면, 첫 미리보기가 B의 제안과 A의 `docId`를 함께 보냅니다.  
근거 · 조회는 보관한 행의 이름·약어를 쓰고, 요청은 최신 행의 제안과 행 ID로 저장한 조회 결과를 조합합니다. 수정 5 지시서 TP2504-01의 최신 입력 요건에 어긋납니다. [조회](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/StandardizePage.tsx:306) · [요청 생성](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/StandardizePage.tsx:347)  
제안 · 조회 결과를 이름·약어에 연결하고, 값이 바뀌면 다시 조회하거나 전송을 중단합니다. 같은 `wait_term` 행을 갱신하는 테스트로 제안과 문서 ID의 짝을 확인합니다.

**[TP2504-R5-02] 높음 · flow.ts:294**  
문제 · 신청 전 미리보기가 A의 제안을 검사하는 동안 목록의 제안 이름·약어·도메인이 B로 바뀌면, `approvalsCreate`가 B를 접수할 수 있습니다.  
근거 · `rebuild`의 대조에서 `proposal`이 빠져 있고, 신청 본문은 재구성한 B를 사용합니다. A에 대한 미리보기와 필수값 검사를 B의 전송에 그대로 사용합니다. [대조](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/rules.ts:213) · [신청 본문](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/flow.ts:294)  
제안 · 제안값을 대조에 포함하고 바뀌면 재검토합니다. 미리보기 대기 중 제안만 바꿔 신청이 전송되지 않는지 단언합니다.

**[TP2504-R5-03] 높음 · flow.ts:335**  
문제 · 최종 적용은 `rebuild()`를 호출한 뒤에도 마지막 미리보기 요청에서 만든 `applyPicks`를 보냅니다. 미리보기 대기 중 바뀐 `wait_term` 제안은 현재 대조를 통과하므로 이전 제안이 적용 본문에 남습니다.  
근거 · `last`는 중단 조건에만 쓰입니다. 수정 5 지시서는 최종 적용도 최신 행으로 요청을 만들도록 요구합니다. 결과 불명 재시도의 본문·키 재전송은 의도된 예외입니다. [최종 적용](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/flow.ts:323)  
제안 · 마지막 재구성 결과로 적용 대상을 확정하고, 미리보기와 달라진 제안은 재검토로 돌립니다. 마지막 미리보기 대기 중 변경된 행을 실제 적용 본문에서 확인하는 테스트를 추가합니다.

**[TP2504-R5-04] 높음 · StandardizePage.tsx:370**  
문제 · 적용 응답을 기다리는 사이 목록이 `building`으로 바뀌면, 409 자동 재미리보기가 실제로 남아 있는 행도 삭제로 표시하고 창을 닫습니다.  
근거 · `building`의 빈 목록은 판정 생성 중이라는 계약입니다. 새 `requestOf`는 기존 `syncGone`의 `building` 확인 없이 빈 목록을 삭제로 해석합니다. [목록 계약](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/packages/api-client/contract/fragments/std-align.openapi.json:16) · [기존 확인](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/StandardizePage.tsx:428)  
제안 · 판정 생성 중에는 요청을 보류하고 행을 삭제로 기록하지 않습니다. 409 응답과 `building` 갱신이 겹치는 테스트로 삭제 표시가 생기지 않는지 확인합니다.

지정 diff를 정적으로 검토했습니다. `git diff --check`는 종료 코드 0이었으며 테스트는 실행하지 않았습니다. 수정 지시서·재리뷰 4·D-060은 `t-p2-604f` 워크트리에서 읽었습니다.