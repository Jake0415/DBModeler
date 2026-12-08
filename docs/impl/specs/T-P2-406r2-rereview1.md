역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-406r2-fix1.md, 리뷰 원문 docs/impl/reviews/T-P2-406r2-review.md, 결정 docs/impl/decisions/D-065-p2-406r2-baseseq.md
작업: T-P2-406r2 재리뷰 1 — 범위 `e46cacf...fa42d3c`(worktree t-p2-406r2, 브랜치 Jake0415/t-p2-406r2).
모델 · effort: gpt-6.2-sol · high
## 범위 제한(속도 규칙 1)
- 이전 지적 01 ~ 06이 고쳐졌는지 + 고친 부분만. 02는 D-065 (C) min(toSeq, ackSeq)가 지시대로인지(정식 해결 406s는 범위 밖 — 409 반복은 지적하지 않음). 06은 직렬 해제 · beforeAll까지만(collab 환경 변수 기본 준비는 F-621). 07은 F-622.
- 01은 **규칙 변경**이다: 미확인 편집이 있으면 순변경과 상관없이 보조 사본(기준본 = 마지막 서버 확인 상태, 내용 = 화면, 잡은 항목 touched)을 쓴다. 이 규칙이 리뷰 01 · R5-01 · 406r R2 ~ R4 순서를 모두 덮는지, 바뀐 기존 기대값(작업자 보고: R5-01 3건 · R2-01 · baseSeq 42 → 0 · 보관 항목 수)이 사양에 맞는지 본다.
- 새 지적은 치명이거나 이번 수정의 회귀(높음)만 막는 실패. 그 밖은 ‘후속 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고침 확인 / 안 고침, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406r2-R1-). 보고는 50줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
