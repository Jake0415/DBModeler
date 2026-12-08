치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- **R4-01 고침.** `git grep`으로 확인한 공유 시스템 목록의 직접 쓰기는 `putSystemInList` 한 곳입니다. 저장·등록·정보 수정은 요청 직전 epoch를 넘깁니다. 완료 시 epoch가 다르면 응답을 버리고 목록만 무효화하며, `cancelRefetch: false`로 새 계정의 진행 중인 재조회를 유지합니다. [useCatalog.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/system/useCatalog.ts:55)
- **R4-02 고침.** 같은 주소에서도 epoch가 바뀌면 판정을 초기화합니다. 새 계정의 `?system`·`?area` 조회가 끝날 때까지 화면을 닫아 두고, 범위 밖 응답은 403 화면으로 먼저 보냅니다. [ImportExcelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/import-excel/ImportExcelPage.tsx:65)
- **같은 계정 경로 회귀 없음.** 저장·정보 수정은 기존 목록 항목을 교체하고, 등록은 새 항목을 추가해 선택합니다. [SystemTab.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-407f/apps/web/src/pages/settings/system/SystemTab.tsx:337)

막는 실패 0건 · outcome `succeeded`. `fc8d11a...d543ce8` 정적 검토 및 `git diff --check` 종료 코드 0. 테스트 미실행.