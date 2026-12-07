역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-702-fix2.md
작업: T-P2-702 재리뷰 2 — 범위 `3cfecba...43522ae`(worktree t-p2-702, 브랜치 Jake0415/t-p2-702). BE L3.
모델 · effort: gpt-6.2-sol · medium
## 범위(속도 규칙 1)
- 재리뷰 1 지적 TP2702R1-01 · 02(막는 실패)와 R1-03 · 04(같이 고침)가 고쳐졌는지 + 고친 부분만(withJobConnection — 한 연결로 회수 · 잡기 · 임대 · 조회 · 만들기, 오류 리스너, finally 한 번 반환 · release(err), 커서 검사, 회수 파일 정리).
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패, 그 밖은 ‘넘김’. 04 · 05는 넘김(F-472 · F-473).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 이전 지적별 고쳐짐/안 고쳐짐, 새 지적 [ID] 심각도 · 파일:줄 / 문제 / 제안(ID 접두 TP2702R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
