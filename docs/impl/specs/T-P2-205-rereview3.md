역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-205-fix3.md
작업: T-P2-205 재리뷰 3 — 범위 `8bf6e12...ed63f97`(worktree t-p2-205)
모델 · effort: gpt-6.2-sol · high
## 볼 것(속도 규칙 1 — 이것만)
- TP2205-R2-01: 409 정리 상태(saving · rebasing · failed, 저장 시점 정책 · 편집값)를 설정 페이지 상태(OrgSync)로 올림 — 재조회 중 탭 왕복에도 잠금 · ‘최신 정책을 확인하는 중’ 유지, 응답 뒤 풀림. 409 뒤 정책은 서버에서 직접 받고 실패 시 잠긴 채 [다시 시도], 캐시 정책을 최신 판으로 쓰지 않음.
- TP2205-R2-02: 재조회 오류가 캐시된 전체 건수보다 우선 — 실패 표시 · [다시 시도] · 다시 시도 중 ‘불러오는 중’.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2205-R3-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
