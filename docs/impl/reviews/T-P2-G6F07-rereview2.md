치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

T-P2-G6F07 재리뷰 2 · `e364aa44` · outcome `succeeded`

- **[TPG6F07-R2-01] R1-01 고쳐짐.** POST 성공 시 창이 닫혀 있어도 `areasKey`를 무효화합니다. POST 응답 직후와 담당 후보 조회 직후에 창 상태를 확인해, 그 사이에 창을 닫았으면 경고와 화면 이동을 건너뜁니다. [SystemPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/system/SystemPage.tsx:186)
- **[TPG6F07-R2-02] R1-03 고쳐짐.** PATCH 성공 시 창 상태를 확인하기 전에 `areasKey`를 무효화합니다. 응답 전에 창을 닫았으면 성공 알림을 건너뜁니다. 추가된 테스트는 목록 갱신 후 창을 다시 열어 새 값이 표시되고 다음 저장이 성공하는지 확인합니다. [SystemPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/src/pages/system/SystemPage.tsx:322) · [system-page.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f07/apps/web/test/system-page.test.ts:1007)

4xx·5xx 응답에서는 새로 추가된 무효화가 실행되지 않습니다. PATCH의 기존 409 리비전 충돌 처리는 유지되며, 실패 시 입력이 사라지는 새 경로는 확인되지 않았습니다.

지정 커밋을 정적으로 검토했고 `git diff --check`는 종료 코드 0이었습니다. 테스트는 실행하지 않았습니다.