치명 0 · 높음 1 · 중간 0 · 낮음 1

- R2-01 해결. 도메인 조회 대기·실패·200 빈 이름에서 POST를 막고 이전 ‘검사 통과’를 지웁니다. 조회 실패가 확정되면 ‘검사 제외’를 표시합니다.
- R2-02 해결. `after.dom`이 없는 속성 용어 변경만 ID별로 한 번 조회하며, `makeLimit(6)`을 적용하고 반려 표시로 빠진 항목의 대기 조회를 취소합니다.
- **TPG6F34-R3-01 · 높음 · 신규 회귀.** 일시적인 GET 500을 `null` 성공값으로 무기한 캐시합니다. 서버가 복구된 뒤 다른 용어를 반려 표시해도 남은 용어는 재조회되지 않아 전체 검사가 계속 제외됩니다. 수정 3 지시서 §고칠 것 2에 맞춰 확정한 이름은 재사용하고, 실패한 조회는 다음 반려 표시 변경 때 재시도하도록 제안합니다. [checkPort.ts:155](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f34/apps/web/src/pages/approvals/checkPort.ts:155)
- **TPG6F34-R3-02 · 낮음 · followups.** 재리뷰 3 지시서 §범위는 대기 중에도 ‘검사 제외’를 요구하지만 기존 검사 탭 문구는 ‘검사하는 중’입니다. 표시 문구를 지시서와 맞추도록 제안합니다. [DocPanel.tsx:529](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f34/apps/web/src/pages/approvals/DocPanel.tsx:529)

결과 `failed`. 지정 diff를 정적으로 검토했고 `git diff --check`는 통과했습니다. 테스트는 실행하지 않았습니다.