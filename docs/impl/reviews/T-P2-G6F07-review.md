치명 0 · 높음 5 · 중간 3 · 낮음 2

**outcome `failed`** · `aa8311bb..4ec43cbc` 정적 리뷰. `git diff --check` 종료 코드 0. 요청 범위에 따라 테스트는 실행하지 않았습니다.

### 높음

**[TPG6F07-01] 높음 · [SystemPage.tsx:71](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/system/SystemPage.tsx:71)**  
계정 A로 새 영역 창을 연 뒤 다른 탭에서 같은 시스템에 생성 권한이 있는 B로 로그인하고, `authGetMe`만 일시 실패하면 B의 세션으로 영역이 생성됩니다. `otherUser`는 확인 실패와 동일 계정을 같은 값으로 처리합니다. 영역 정보 수정도 창을 열 때만 확인하고 저장은 바로 보냅니다(`:270–280`).  
근거는 BH-system-012·026과 목업 `system.html:141,248`, `app.js:286–289`입니다. 쓰기 직전에 사용자와 권한을 확인하고, 확인 실패 시 입력을 보존한 채 재시도할 수 있게 하세요.

**[TPG6F07-02] 높음 · [SystemPage.tsx:140](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/system/SystemPage.tsx:140)**  
재확인 응답을 기다리는 동안 [취소]를 눌러도 응답이 돌아오면 생성 요청이 나갑니다. 관리자 경로에서는 첫 생성에 성공한 뒤 후보 조회를 기다리는 동안 [만들기]가 다시 켜지고 멱등 키도 이미 정리되어, 재클릭하면 다른 키로 두 번째 POST가 나갑니다(`:157–170,187–199`).  
근거는 BH-system-012와 목업 `system.html:141`의 확인 → 생성 → 이동 흐름입니다. 취소한 재확인은 폐기하고, 생성 잠금은 성공 후 이동까지 유지하세요. 지연 응답과 연속 클릭에서 POST 건수를 단언하는 시험이 필요합니다.

**[TPG6F07-03] 높음 · [areaRules.ts:156](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/system/areaRules.ts:156)**  
모델러에게는 기한이 만료된 외주 모델러도 담당 후보로 보일 수 있습니다. 참조자 API는 `id·name·roles`만 내려주므로 `until`이 빠진 후보가 `model.edit`를 통과합니다. 그 후보를 선택해 저장하면 서버가 실제 기한으로 다시 판정해 거부합니다.  
근거는 BH-system-027, 목업 `system.html:196–197`, `cc-candidates.ts:15–20`, `catalog.service.ts:366–369`입니다. 서버가 편집 가능 여부를 판정한 후보를 사용하세요. 참조자 목록의 500명 상한도 후보 전체를 보장하지 못합니다.

**[TPG6F07-04] 높음 · [ddlRules.ts:66](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/ddl/ddlRules.ts:66)**  
모델은 조회할 수 있지만 결재 문서는 볼 수 없는 계정에도 이전 확정본의 결재 문서 번호가 드롭다운과 `snap=` 주소에 표시됩니다. D-063에 따라 모델 버전 목록에는 완료 문서 번호가 실릴 수 있지만, DDL 응답은 같은 사용자에게 `docId: null`을 반환합니다. 이 경우 선택 후 같은 버전이 `snap:`과 `ver:` 두 항목으로 나타납니다.  
근거는 BH-ddl-027, D-063 §결정, DDL 계약 `outputs-contract.ts:50–55`의 F-449입니다. DDL 열람 규칙을 통과한 번호만 표시하고, 나머지 확정본은 `ver=`로 선택하게 하세요. 현재 시험은 문서 번호가 보이는 경우의 이동 주소만 단언합니다.

**[TPG6F07-05] 높음 · [DefaultArea.tsx:39](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/ddl/DefaultArea.tsx:39)**  
두 시스템을 조회·편집할 수 있고 두 곳에 모두 활성 영역이 있으면, `/ddl?system=두번째시스템`도 API 목록 첫 시스템의 영역을 열 수 있습니다. 이어서 주소에 요청한 `system`과 실제 `area`가 함께 남습니다.  
근거는 MS-ddl-1과 목업 `ddl.html:86`, `app.js:253–261,983–984`입니다. 주소와 현재 시스템을 먼저 해석한 뒤 그 시스템에서 기본 영역을 고르세요. 현재 화면 시험은 시스템이 하나인 경우만 확인합니다.

### 중간

**[TPG6F07-06] 중간 · [DdlPage.tsx:190](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/ddl/DdlPage.tsx:190)**  
기준을 열람 제한 사본으로 바꾸면 `tables`가 없어 이전 기준의 트리가 남습니다. 반대로 모델 → DDL → 시스템으로 이동할 때, DDL이 트리를 한 번도 게시하지 않았어도 정리 함수가 모델에서 남긴 트리를 지웁니다(`:214–216`). 근거는 BH-ddl-026, 목업 `ddl.html:185`, `treeCmdBus.ts:108–110,133–146`입니다. 현재 기준에 맞춰 트리를 갱신하고 DDL이 게시한 상태만 정리하세요.

**[TPG6F07-07] 중간 · [SystemPage.tsx:463](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/system/SystemPage.tsx:463)**  
영역 A와 B의 수정 동작을 차례로 실행한 뒤 A의 확인 응답이 늦게 도착하면, 이미 열린 B 창이 A 창으로 바뀝니다. 근거는 BH-system-026과 목업 `system.html:194–198,245–247`입니다. 마지막 실행의 확인 응답만 창을 열도록 하세요.

**[TPG6F07-08] 중간 · [DefaultArea.tsx:39](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/ddl/DefaultArea.tsx:39)**  
한 시스템의 영역 목록이 404 또는 500이고 나머지가 빈 목록이면, 화면은 조회 실패를 숨기고 ‘열 수 있는 업무 영역이 없습니다’를 표시합니다. 근거는 MS-ddl-1의 기본 영역 진입과 공통 오류 처리 `AreaHead.tsx:46–49`입니다. 후보를 찾지 못했고 조회 오류가 남았다면 오류와 재시도 경로를 표시하세요.

### 낮음

**[TPG6F07-09] 낮음 · [areaRules.ts:166](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/system/areaRules.ts:166)**  
영문으로 끝나는 시스템 이름의 무담당 경고에 목업의 `통합ERP를` 대신 `통합ERP을(를)`이 표시됩니다. 단위 시험도 이 문구를 기대합니다(`system-rules.test.ts:241`). 근거는 목업 `system.html:141`, `app.js:118`입니다. 목업과 같은 조사 함수와 기대값을 사용하세요.

**[TPG6F07-10] 낮음 · [OrgTab.tsx:27](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/settings/org/OrgTab.tsx:27)**  
기관 사전 이름에 목업의 `KDA 표준사전` 대신 `기관 사전`이 표시됩니다. 읽기 전용 시험은 사전 이름 값까지 확인하지 않습니다(`settings-org.test.ts:388`). 근거는 SC-40과 목업 `settings.html:58–59`입니다. 읽기 전용 필드에 표시할 이름을 맞추고 값도 단언하세요.