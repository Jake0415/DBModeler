역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-405-fix3.md
작업: T-P2-405 재리뷰 3 — 범위 `930d51c...c025807`(worktree t-p2-405, 수정 3: sysDrafts.ts 새 파일 · SystemTab.tsx · SettingsPage.tsx · apps/web/test/settings-system.test.ts)
모델 · effort: gpt-6.2-sol · high
## 볼 것(속도 규칙 1 — 이것만)
- TP2405-R2-01(요청 중 마지막 입력 보존 — 성공 응답 저장값 === 마지막 입력일 때만 초안 삭제)과 R2-02(저장 성공으로 초안 0 → 열린 확인 창 닫고 대기 이동 이어 감, 실패면 창 유지)가 고쳐졌는지.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적으로 센다: 이전 회차에서 고친 R1-01(사용자 · 역할 탭 경유 이동 차단) · R1-02 · R1-03(#sys · #users 해시) · TP2405-04가 다시 깨졌는지.
- 그 밖의 새 중간 · 낮음, 이번 수정과 무관한 높음은 ‘followups 후보’로 따로 적는다(막는 실패 아님).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만(필요하면 `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/settings-system.test.ts`).
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2405-R3-). outcome: 막는 실패 0이면 succeeded. 보고 전송
