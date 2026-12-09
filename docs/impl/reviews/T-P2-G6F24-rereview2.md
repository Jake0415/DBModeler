치명 0 · 높음 1 · 중간 0 · 낮음 0

T-P2-G6F24 재리뷰 2 · `2a53d9dc` · outcome `failed`

**TPG6F24-R1-04 · 고쳐짐.** `고객 번호`의 `객 ` 조각을 서버에 보내지 않고, 병합한 후보의 이름을 원래 두 글자 조각으로 다시 검사하므로 `객체유형`이 제외됩니다. 추가된 테스트는 후보 제외와 해당 요청이 없음을 확인합니다. [dictPort.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f24/apps/web/src/pages/model/dictPort.ts:32) · [회귀 테스트](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f24/apps/web/test/model-dict-port-g6f24.test.ts:63)

**[TPG6F24-R2-01] 높음(회귀) · [dictPort.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f24/apps/web/src/pages/model/dictPort.ts:32)**  
문제 — 용어명에 공백을 허용하는 정책에서 `객 번`을 입력하면 기존에 조회되던 `고객 관리`가 누락됩니다. `객 `과 ` 번`이 모두 걸러져 33행에서 빈 목록을 반환합니다.  
근거 — 목업 1662행은 `고객 관리`에 `객 `이 들어 있으므로 후보로 포함합니다. 용어명 검사도 정책에서 `space`를 허용하면 내부 공백을 허용합니다. [목업](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f24/docs/ux/mockups/model.html:1662) · [용어명 검사](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f24/packages/rules/src/dict-check.ts:140)  
제안 — 공백 자체가 일치하는 후보도 조회할 수 있게 하고, 병합 후 원래 두 글자 조각으로 검사하는 조건을 유지합니다.

`git show --check --oneline 2a53d9dc` 종료 코드 0. 정적 검토이며 테스트는 실행하지 않았습니다.