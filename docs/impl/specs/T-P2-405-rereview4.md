역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-405-fix4.md
작업: T-P2-405 재리뷰 4 — 범위 `c025807...b685deb`(worktree t-p2-405, SettingsPage.tsx · SystemTab.tsx · apps/web/test/settings-system.test.ts)
모델 · effort: gpt-6.2-sol · high
## 볼 것(속도 규칙 1 — 이것만)
- TP2405-R3-01이 고쳐졌는지: 차단 직후(렌더 전) 저장 성공 → 이동 이어 감, 취소 직후 저장 성공 → 예외 없음 · 이동 없음 · 결과 반영. proceed()는 렌더된 blocked 상태에서만.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적: R2-01 · R2-02 · R1-01 ~ 03 · TP2405-04가 다시 깨졌는지.
- 그 밖(UsersTab blockerRef 등 이번 수정 밖)은 ‘followups 후보’로 따로.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만(필요하면 `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/settings-system.test.ts`).
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2405-R4-). outcome: 막는 실패 0이면 succeeded. 보고 전송
