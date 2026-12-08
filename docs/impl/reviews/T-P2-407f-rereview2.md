치명 1 · 높음 1 · 중간 1 · 낮음 0  
막는 실패 2 · outcome `failed`

- **TP2407f-R1-01 · 치명 · 안 고침.** 계정이나 역할이 바뀐 응답을 받으면 목록을 지웁니다. 다만 세션 확인 중에도 이전 `Me`로 시스템 바꾸기 메뉴를 열 수 있어, 응답이 오기 전에 이전 계정의 이름이 표시됩니다. `viewScope`만 기관 전체에서 담당 시스템으로 좁아진 경우에는 `/auth/me` 응답에 그 값이 없어 확인을 마친 뒤에도 기존 목록이 남습니다. D-054에 맞춰 세션 확인 중에는 목록 표시를 보류하고, 확인한 조회 범위에 목록 캐시를 연결해야 합니다. [SessionGate.tsx:49](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/session/SessionGate.tsx:49) · [SessionGate.tsx:144](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/session/SessionGate.tsx:144) · [auth.controller.ts:181](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/api/src/auth/auth.controller.ts:181)
- **TP2407f-R1-02 · 고침.** 팝업과 항목에 `menu`·`menuitem` 역할이 있습니다. 첫 조회가 끝나면 첫 항목으로 초점을 옮기며, ↓·↑·Home·End는 `DropMenu`가 처리합니다. [ModelTree.tsx:23](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/shell/ModelTree.tsx:23) · [DropMenu.tsx:44](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/shell/DropMenu.tsx:44)
- **TP2407f-R1-03 · 고침.** 기본 시스템 홈과 모델·DDL·산출물의 영역 주소에서 실제로 열린 시스템을 셸에 전달합니다. 트리는 같은 코드의 항목에 강조와 `aria-current`를 적용합니다. [SystemPage.tsx:319](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/system/SystemPage.tsx:319) · [AreaHead.tsx:31](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/ddl/AreaHead.tsx:31) · [ModelTree.tsx:34](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/shell/ModelTree.tsx:34)
- **TP2407f-01 · 높음 · 안 고침(부분 수정).** 캐시가 빈 첫 조회에서는 두 응답을 기다리고 범위 밖 403을 우선합니다. 캐시된 `?system=`을 백그라운드에서 다시 조회할 때는 `isLoading`이 `false`라 영역 쪽이 먼저 완료되면 가져오기 화면이 열립니다. 시스템 응답이 뒤늦게 403이면 그때 오류 화면으로 이동합니다. 수정 2 지시서에 따라 주소에 지정된 두 값의 재조회가 끝날 때까지 화면 표시를 보류해야 합니다. [ImportExcelPage.tsx:59](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/import-excel/ImportExcelPage.tsx:59)

**참고(followups)**

- **[TP2407f-R2-01] 중간 · [SessionGate.tsx:68](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/session/SessionGate.tsx:68)**  
  문제 — DDL의 권한 재확인 중 전체 `catalog` 무효화가 이미 진행 중인 영역 조회를 취소하고 다시 시작할 수 있습니다.  
  근거 — TP2703-03 경로는 `auth/me`와 영역 조회를 함께 갱신합니다. 두 번째 무효화는 기본 동작으로 진행 중인 재조회를 취소합니다.  
  제안 — 권한 갱신 시 이미 진행 중인 영역 조회를 재사용할 수 있는지 확인하세요. [DdlPage.tsx:251](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/ddl/DdlPage.tsx:251)

`b4f48ab...0d5ff93`을 정적으로 검토했습니다. 로그인·로그아웃의 캐시 초기화와 세션 만료 분기에서 추가로 막는 회귀는 발견하지 못했습니다. `git diff --check`는 통과했고 시험은 실행하지 않았습니다.