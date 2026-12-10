역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, 이전 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F38-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F38-fix1.md, 결정 D-091 덧붙임 15
작업: T-P2-G6F38 재리뷰 1 — `git diff b67fdecf..979c811d`(수정 1 커밋만). worktree t-p2-g6f38.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1)
- 이전 지적 TPG6F38-01이 고쳐졌는지 + 고친 부분만 본다: packages/rules/src/naming.ts TOKEN_RE `Seq2|[A-Za-z]+` — `%(Table1)` 글자 그대로 · 경고 없음 · 저장 가능, `%(Seq)2` 예전 치환, `%(Seq2)` 두 자리, 모르는 자리표시 경고 유지. 회귀 시험 단언 강도.
- TPG6F38-02는 조정자 결정(D-091 덧붙임 15 · F-807)으로 제외 — 다시 지적하지 않는다.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups’로 표시.
- 참고: worktree의 typecheck가 node_modules/@neodb/domain 링크(main 체크아웃) 때문에 Seq2를 못 찾는 것은 환경 문제(병합 뒤 main에서 확인).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F38-R1-. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
