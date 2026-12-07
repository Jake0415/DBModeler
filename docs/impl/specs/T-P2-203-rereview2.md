역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-203-fix2.md
작업: T-P2-203 재리뷰 2 — 범위 `3177c03...3ca3c2c`(worktree t-p2-203)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- computeFinals 한 번 계산(이름 · 약어 = 요청 칸 ?? 사전 원본, 참조 ID = 같은 신청 신규 → 같은 이름 살아 있는 행 중 최소 id, 코드 scope · targetSystem 공백 → null)을 lockPlan · 재검사 · SQL 쓰기가 모두 쓰는지(R1-01 · 02 · 04).
- R1-03: 잠금 전 사실로 잠금 목록 → 잠근 뒤 다시 읽어 계산한 목록이 잡은 잠금 밖이면 recheck_fail.
- R1-05: 코드값 스냅샷 = code_values 행 전체 칸.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2203-R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
