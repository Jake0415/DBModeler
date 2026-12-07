역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406-fix1.md
작업: T-P2-406 재리뷰 1 — 범위 `6b5d50f...c080ee6`(worktree t-p2-406, 브랜치 Jake0415/t-p2-406). FE L3.
모델 · effort: gpt-6.2-sol · medium
## 범위(속도 규칙 1)
- 이전 지적 TP2406-01 ~ 07이 고쳐졌는지 + 고친 부분만 본다. 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖의 새 지적은 ‘넘김’으로 표시한다.
- 08 ~ 10은 넘김(F-468 ~ 470) — 다시 지적하지 않는다.
- 이미 알려진 한계: 되돌리기가 Yjs 맵 항목을 직접 지움(del 표시 아님) — followup F-474(406w)로 넘김, 지적하지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 이전 지적별 고쳐짐/안 고쳐짐, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 제안(ID 접두 TP2406R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
