역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, 이전 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F40-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F40-fix1.md
작업: T-P2-G6F40 재리뷰 1 — `git diff 3c24fed5..8bfc420b`(수정 1 커밋만). worktree t-p2-g6f40.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1)
- 이전 지적 TPG6F40-01 · 02가 고쳐졌는지 + 고친 부분만:
  - 01: e2e/fixtures/scenario-db.ts afterAll — 시작 지문이 있으면 시험 본문 실행 여부와 상관없이 restoreSeed + 지문 확인, 시작 지문 없이 다시 만든 경로는 잠금을 풀기 전에 TEMPLATE 지문 비교. 종료 정리 시간 제한(시작의 3배)이 관문 전체 시간에 미치는 영향. 잠금 확인(TP113-06) 유지.
  - 02: restart-probe/probe.config.ts outputDir · JSON 보고가 PROBE_OUT_DIR(os.tmpdir) 고정 · 없으면 시작 거부, 바깥 test-results 보존 확인 시험. 바깥 회귀 시험이 관문에서 돌 때 공용 DB · 잠금 · test-results를 건드리지 않는지.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups’로 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F40-R1-. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
