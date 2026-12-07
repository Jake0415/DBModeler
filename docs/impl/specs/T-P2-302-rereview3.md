역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-302-fix3.md
작업: T-P2-302 재리뷰 3 — 커밋 e9e7536(worktree t-p2-302). 변경 보기: `git diff 6e14145 e9e7536`
모델 · effort: gpt-6.2-sol · high
## 범위(속도 규칙 1)
- 재리뷰 2의 막는 지적 TP2302-R2-01이 고쳐졌는지만: 시트 결과의 valueCells(원본 값 있는 셀 수)로 빈 시트를 가려, 값이 있는데 필수 머리글이 없으면 HEADER_MISSING(파일 전체 막음) · 정말 빈 시트는 건너뜀 · 수정 1 · 2의 상한 · 희소 저장 · 257열 이후 머리글 보관 유지.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖은 참고로 적는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2302-R3-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
