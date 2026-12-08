치명 1 · 높음 3 · 중간 0 · 낮음 0  
막는 실패 4 · outcome `failed`

- **TP2407f-01 — 안 고침(부분 수정).** 두 조회가 성공하면 영역의 소속 시스템과 지정 영역이 선택됩니다. 다만 `?system=` 조회가 진행 중이어도 영역과 소속 시스템이 먼저 확인되면 가져오기 화면이 열립니다. 영역 조회가 500이면 `areaErr`가 명시 시스템의 범위 밖 403도 가립니다. `T-P2-407f-fix1`의 두 값 독립 검사와 목업 `app.js:990`을 충족하려면 두 조회의 판정을 마친 뒤 화면을 열고, 어느 쪽이든 범위 밖이면 공통 403을 우선해야 합니다. [ImportExcelPage.tsx:53](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/import-excel/ImportExcelPage.tsx:53)
- **TP2407f-02 — 고침.** 영역 404는 무시하고, 범위 밖 403은 공통 범위 오류로 이동하며, 일반 403·401·500은 `CatalogFail`에 전달합니다. [ImportExcelPage.tsx:54](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/import-excel/ImportExcelPage.tsx:54)

**[TP2407f-R1-01] 치명 · [ModelTree.tsx:21](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/shell/ModelTree.tsx:21)**  
문제 — API는 조회 범위를 거르지만, 메뉴는 계정과 범위를 구분하지 않는 목록 캐시를 새 응답이 오기 전에 표시합니다. 같은 탭의 세션이나 조회 범위가 바뀌면 이전 범위의 시스템 이름이 잠시 노출될 수 있습니다.  
근거 — D-054의 범위 밖 이름 노출 금지. `useCatalog.ts:21,44`의 고정 키와 `ModelTree.tsx:22–26`의 즉시 렌더링.  
제안 — 현재 세션과 조회 범위에서 확인된 목록만 표시하고, 이전 캐시가 남아 있는 경우를 시험에 추가하세요.

**[TP2407f-R1-02] 높음 · [ModelTree.tsx:22](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/shell/ModelTree.tsx:22)**  
문제 — 첫 조회 때 ↓로 메뉴를 열면 초점이 버튼에 남습니다. 목록이 도착한 뒤에도 ↓·↑·Home·End로 항목에 진입할 수 없습니다. 버튼의 `aria-haspopup="true"`는 메뉴 역할을 알리지만 팝업에는 해당 역할이 없습니다.  
근거 — 목업 `app.js:2626,2958–2960,3132`. `DropMenu.tsx:20–29,44–45`는 열리는 순간에만 첫 항목에 초점을 주고, 항목 이동 키는 팝업 내부에서만 처리합니다.  
제안 — 목록이 도착하면 첫 링크로 초점을 옮기고, 팝업의 실제 역할에 맞춰 ARIA를 선언하세요. 캐시가 비어 있는 키보드 경로를 시험하세요.

**[TP2407f-R1-03] 높음 · [ModelTree.tsx:40](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/shell/ModelTree.tsx:40)**  
문제 — `?system=`만 읽어 기본 시스템 홈과 `?area=`로 연 모델·DDL·산출물에서는 현재 시스템 강조와 `aria-current`가 빠집니다.  
근거 — 목업 `app.js:984,2965,3132`는 실제로 열린 시스템을 표시합니다. `SystemPage.tsx:584`는 주소에 시스템이 없어도 목록의 첫 시스템을 엽니다.  
제안 — 화면이 확정한 시스템 코드를 트리에 전달하고, 기본 시스템과 영역 주소에서도 현재 항목을 단언하세요.

`08c14c4...b4f48ab`를 정적으로 검토했습니다. 버튼 위치·접근 가능한 이름과 `/system?system=<코드>` 링크를 확인했습니다. `git diff --check`는 통과했고 시험은 실행하지 않았습니다.