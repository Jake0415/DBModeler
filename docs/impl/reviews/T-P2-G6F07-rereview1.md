치명 0 · 높음 3 · 중간 1 · 낮음 0

T-P2-G6F07 재리뷰 1 · `017a281c` · outcome `failed`  
커밋과 변경된 시험을 정적으로 검토했습니다. `git diff --check` 종료 코드는 0입니다. 시험은 실행하지 않았습니다.

- **01 고쳐짐.** 사용자 확인 실패 시 POST/PATCH를 보내지 않고 창과 입력을 유지합니다. 수정 창을 열 때 확인에 실패해도 창을 열고, 저장 직전에 다시 확인합니다. [SystemPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/system/SystemPage.tsx:309)
- **02 안 고쳐짐.** 확인 중 취소하면 POST는 0회이고, 생성 성공 후 후보 조회 중에도 잠금과 멱등 키가 유지됩니다. 다만 아래처럼 창을 닫은 뒤 늦게 끝난 성공 경로가 화면을 이동시킵니다. [SystemPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/system/SystemPage.tsx:169)
- **03 서버 거부 처리 고쳐짐.** 담당 자격 400과 권한 403에서 알림을 표시하고 창과 입력을 유지하는 시험이 추가됐습니다. [system-page.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/test/system-page.test.ts:956)
- **04 안 고쳐짐.** 최초 조회에서 번호가 숨겨지고, 일반 네트워크 실패와 500 응답은 번호 없는 `ver=` 항목 하나로 처리됩니다. 재조회 중에는 아래처럼 이전 판정이 남습니다. [ddlRules.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/ddl/ddlRules.ts:73)
- **05 고쳐짐.** 지정한 시스템 안에서만 기본 영역을 고릅니다. 볼 수 없는 시스템 코드이거나 활성 영역이 없으면 빈 상태를 표시합니다. [DefaultArea.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/ddl/DefaultArea.tsx:23)

**[TPG6F07-R1-01] 높음 · 02 미해결**  
POST가 진행 중이거나 성공 후 후보 조회가 진행 중일 때 창을 닫아도, 성공 경로가 늦게 돌아오면 알림을 띄우고 모델 화면으로 이동합니다. 재리뷰 지시서 02의 닫힌 창 응답 폐기 조건에 따라, POST와 후보 조회가 끝난 직후 창이 열려 있는지 각각 확인해야 합니다. [SystemPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/system/SystemPage.tsx:182)

**[TPG6F07-R1-02] 높음 · 04 미해결**  
이전에 `approvalsGet` 200을 받은 DDL 화면에 다시 들어가면, 재조회가 끝나기 전에도 캐시된 번호와 `snap:` 선택지가 표시됩니다. 응답 본문 읽기가 예외로 끝나면 이전 성공값이 오류 이후에도 남습니다. BH-ddl-027과 재리뷰 지시서 04에 맞춰 현재 조회에서 200으로 확인된 문서만 표시해야 합니다. [DdlPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/ddl/DdlPage.tsx:180)

**[TPG6F07-R1-03] 높음 · 이번 수정의 회귀**  
PATCH 전송 뒤 창을 닫으면, 서버가 저장에 성공해도 새 `useAlive` 검사에서 목록 갱신을 건너뜁니다. 같은 화면에서 영역을 다시 열면 이전 값과 `rev`로 시작해 다음 저장이 409로 거부될 수 있습니다. BH-system-026과 목업 `system.html:248–250`의 저장 후 갱신에 맞춰, 성공 응답은 닫힌 창에 대한 처리 없이 목록 캐시에 반영해야 합니다. [SystemPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/system/SystemPage.tsx:316)

**[TPG6F07-R1-04] 중간 · 참고**  
일반 네트워크 실패와 5xx 응답은 생성 잠금을 풀고 같은 입력의 멱등 키를 유지합니다. 응답 본문을 읽다가 예외가 발생하면 잠금 해제에 도달하지 못해 창을 닫기 전까지 재시도할 수 없습니다. 이 예외 경로는 수정 전에도 있었습니다. [SystemPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/system/SystemPage.tsx:182) · [fetch.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/packages/api-client/src/fetch.ts:116)