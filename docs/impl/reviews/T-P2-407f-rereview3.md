치명 2 · 높음 1 · 중간 0 · 낮음 1
막는 실패 3 · outcome `failed` · 재리뷰 3 `0d5ff93...f28909f`

- **TP2407f-R1-01 · 안 고침(부분 수정).** 메뉴를 열 때마다 열림 번호와 세션 확인 번호로 전용 조회를 만들고, `gcTime: 0`을 적용합니다. 경로 이동에 따른 세션 확인 중에는 요청을 보류하고 ‘불러오는 중’만 표시합니다. 같은 경로에서 세션을 다시 확인할 때는 아래 R3-01이 남습니다. [ModelTree.tsx:34](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/shell/ModelTree.tsx:34)
- **TP2407f-R2-01 · 고침.** `useMe`의 전체 `catalog` 무효화가 제거되어 DDL이 시작한 영역 재조회를 다시 취소하는 원인이 사라졌습니다. 캐시 삭제를 되돌리면서 생긴 시스템 홈 회귀는 R3-02입니다. [SessionGate.tsx:50](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/session/SessionGate.tsx:50) · [DdlPage.tsx:251](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/ddl/DdlPage.tsx:251)
- **TP2407f-01 · 높음 · 안 고침(부분 수정).** 첫 진입에서는 두 조회가 끝날 때까지 캐시된 오류 판정을 보류하고 늦은 403을 처리합니다. 같은 경로에서 판정을 마친 A → 조회 중인 B → A로 돌아오면 `decided`에 A가 남아 있어, A 재조회 중에도 캐시된 화면을 다시 열 수 있습니다. 수정 3 지시서에 맞춰 `?system`·`?area`가 바뀔 때 이전 판정 완료 상태를 초기화해야 합니다. [ImportExcelPage.tsx:63](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/import-excel/ImportExcelPage.tsx:63)

**새로 확인한 막는 실패**

- **[TP2407f-R3-01] 치명 · [SessionGate.tsx:157](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/session/SessionGate.tsx:157)**  
  문제 — 메뉴가 열린 채 같은 경로에서 `/auth/me`가 다시 조회되면, 계정이 바뀐 뒤에도 이전 계정의 시스템 이름이 메뉴에 남습니다.  
  근거 — D-054는 현재 조회 범위의 목록만 허용합니다. DDL의 권한 재확인은 경로 이동 없이 `/auth/me`를 갱신합니다. 이때 `checking`과 `epoch`가 그대로여서 열린 메뉴의 조회가 갱신되지 않습니다. [DdlPage.tsx:251](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/ddl/DdlPage.tsx:251)  
  제안 — 같은 경로의 세션 재확인도 메뉴에 전달해 확인 중에는 목록을 가리고, 완료 후 다시 조회하세요.
- **[TP2407f-R3-02] 치명 · [SystemPage.tsx:583](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/system/SystemPage.tsx:583)**  
  문제 — 시스템 홈에 이전 계정의 범위 밖 시스템 이름이 표시될 수 있습니다.  
  근거 — 계정 전환을 `/auth/me`에서 확인해도 수정 3은 공유 목록 캐시를 유지합니다. 기본 시스템 홈은 새 목록 응답을 기다리는 동안 그 캐시의 첫 시스템을 제목으로 표시합니다. RBAC R-11은 범위 밖 시스템의 열람을 제한합니다. [29-rbac-r2.md:59](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/docs/ux/29-rbac-r2.md:59)  
  제안 — 계정이 바뀌면 시스템 홈이 새 계정에서 확인된 목록으로만 기본 시스템을 고르게 하세요.

**참고**

- **[TP2407f-R3-03] 낮음 · [system-page.test.ts:528](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/test/system-page.test.ts:528)**  
  문제 — 빈 줄에 끝 공백이 있습니다. 근거 — `git diff --check` 실패 1건. 제안 — 끝 공백을 제거하세요.

로그인·로그아웃의 캐시 초기화와 세션 만료·회수 리다이렉트에서는 정적 검토상 회귀를 발견하지 못했습니다. 시험은 실행하지 않았습니다.