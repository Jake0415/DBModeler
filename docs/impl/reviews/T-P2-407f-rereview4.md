치명 1 · 높음 1 · 중간 0 · 낮음 0  
막는 실패 2 · outcome `failed` · T-P2-407f 재리뷰 4 `f28909f...fc8d11a`

- **R1-01 · 고침.** 메뉴를 열 때마다 전용 조회로 목록을 받고, 세션 확인 중에는 목록을 가립니다. [ModelTree.tsx:37](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/shell/ModelTree.tsx:37)
- **R3-01 · 고침.** 같은 경로에서도 `/auth/me`를 다시 묻는 동안 열린 메뉴를 가리고, 계정 정체가 바뀌면 새 epoch로 목록을 조회합니다. [system-page.test.ts:659](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/test/system-page.test.ts:659)
- **R3-02 · 안 고침(부분 수정).** 기존 목록은 초기화되지만, 이전 계정의 저장 응답이 뒤늦게 도착하면 범위 밖 시스템 이름을 다시 표시할 수 있습니다. 아래 R4-01에 한 건으로 집계했습니다. [SystemPage.tsx:586](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/system/SystemPage.tsx:586)
- **01 · 고침.** `?system` 또는 `?area`가 바뀌면 판정 완료를 초기화합니다. 추가된 시험은 A → B → A에서 A를 다시 조회하는 동안 화면이 닫혀 있는지 확인합니다. [ImportExcelPage.tsx:63](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/import-excel/ImportExcelPage.tsx:63) · [import-excel-page.test.ts:819](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/test/import-excel-page.test.ts:819)
- **R3-03 · 고침.** 끝 공백이 제거됐고 `git diff --check f28909f...fc8d11a`는 종료 코드 0입니다.
- **R2-01 · 재발 없음.** ID·역할·담당 시스템·구분이 같은 응답에서는 `resetQueries`와 epoch 증가를 건너뜁니다. 영역 재조회가 취소되지 않는지 확인하는 시험이 추가됐습니다. [sessionIdentity.ts:35](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/session/sessionIdentity.ts:35) · [system-page.test.ts:703](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/test/system-page.test.ts:703)

**[TP2407f-R4-01] 치명 · [sessionIdentity.ts:38](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/session/sessionIdentity.ts:38)**  
**문제** — 계정 전환 전에 시작한 시스템 저장이 캐시 초기화 후 완료되면, 시스템 홈에 새 계정의 범위 밖 이름이 표시될 수 있습니다.  
**근거** — D-056과 수정 4 지시서는 새 계정의 목록 응답을 기다리도록 요구합니다. 이전 저장의 완료 처리는 빈 공유 목록에 저장 결과를 넣고, 시스템 홈은 그 첫 항목을 제목으로 사용합니다. [SystemTab.tsx:311](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/settings/system/SystemTab.tsx:311) · [SystemPage.tsx:586](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/system/SystemPage.tsx:586)  
**제안** — 저장을 시작한 계정의 epoch가 현재 epoch와 일치할 때만 응답을 공유 캐시에 반영하세요.

**[TP2407f-R4-02] 높음 · [ImportExcelPage.tsx:65](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/import-excel/ImportExcelPage.tsx:65)**  
**문제** — 같은 주소에서 계정이 바뀌면 캐시는 초기화되지만 주소 판정은 완료 상태로 남습니다. `?area` 조회보다 새 시스템 목록이 먼저 도착하면 기본 시스템의 가져오기 화면이 열리고, 영역의 403이 도착한 뒤에야 오류 화면으로 이동합니다.  
**근거** — D-056은 계정 정체가 바뀐 뒤 재확인 중인 목록을 가리도록 정합니다. 현재 코드는 URL 값이 바뀔 때만 판정을 초기화합니다. [ImportExcelPage.tsx:63](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/import-excel/ImportExcelPage.tsx:63)  
**제안** — 판정 키에 계정 epoch를 포함해, 새 계정에서 주소에 지정된 조회가 끝날 때까지 화면 표시를 보류하세요.

로그인·로그아웃의 캐시 초기화와 세션 만료·회수 분기에서 추가 회귀를 발견하지 못했습니다. 기준 문서는 `main`에서 읽었고, 판정은 정적 검토에 근거합니다. 테스트는 실행하지 않았습니다.