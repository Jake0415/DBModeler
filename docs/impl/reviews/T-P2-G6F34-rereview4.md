치명 0 · 높음 0 · 중간 1 · 낮음 0

R3-01 해결. GET 500은 오류로 남고, 반려 표시를 바꾸면 현재 필요한 조회 중 실패한 건만 다시 요청합니다. 추가 시험은 복구 후 재검사 POST와 결과 표시를 확인합니다. 200 응답의 빈 도메인 이름은 같은 문서 리비전에서 캐시해도 검사 제외가 유지됩니다. [checkPort.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f34/apps/web/src/pages/approvals/checkPort.ts:165) · [g6f34-fix4.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f34/apps/web/test/g6f34-fix4.test.ts:48)

- [TPG6F34-R4-01] 중간 · followups(F-828). 반려 표시를 바꿀 때 아직 진행 중인 GET이 직후 실패하면 그 변경으로는 재시도되지 않아 검사 제외가 유지됩니다. D-091 덧붙임 25에 따라 서버 재검사로 이전할 때 이 순서도 검증하세요. [checkPort.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f34/apps/web/src/pages/approvals/checkPort.ts:176)

결과 `succeeded`. 지정 diff에서 잘못된 ‘검사 통과’ 경로는 확인되지 않았습니다. `git diff --check`는 통과했고 테스트는 실행하지 않았습니다.