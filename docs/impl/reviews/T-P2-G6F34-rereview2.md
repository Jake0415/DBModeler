치명 0 · 높음 2 · 중간 0 · 낮음 0

R1-01 해결. 초안 저장·복원과 `redoArchives`가 `DRAFT_TEXTS`를 공유하고, 이전 초안의 `dupWhy`는 빈 문자열로 복원합니다.
- **TPG6F34-R2-01 · 높음** [checkPort.ts:125](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f34/apps/web/src/pages/approvals/checkPort.ts:125) — 용어 상세가 200이어도 `relations.domain`에서 이름을 얻지 못하면 도메인 없이 POST를 보냅니다. R1-02의 요구대로 이 경우에도 재검사를 ‘검사 제외’로 처리해야 합니다.
- **TPG6F34-R2-02 · 높음 · 신규 회귀** [checkPort.ts:124](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f34/apps/web/src/pages/approvals/checkPort.ts:124) — 반려 표시 한 번에 최대 999건의 상세 GET을 동시에 시작합니다. 도메인 칸이 없는 엔터티 용어(ST-R06)까지 조회하며, 그중 한 건만 실패해도 전체 재검사가 제외됩니다. 조회 대상을 도메인이 필요한 용어로 좁히고 동시 요청 수를 제한해야 합니다.

결과 `failed`. 지정 커밋 범위를 읽기 전용으로 검토했고 `git diff --check`를 통과했습니다. 테스트는 실행하지 않았습니다.