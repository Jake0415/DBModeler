역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-020-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-020-fix1.md
작업: T-P3-020 재리뷰 1 — `git diff 30905aae..7aa9019b`(수정 1만). worktree t-p3-020.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3020-01 고쳐졌는지: vitest.config.ts 기본 = 느린 시험 포함, VITEST_EXCLUDE_SLOW=1 · 명시 --exclude일 때만 제외. trace:test 경로(scripts/trace-test.mjs의 vitest 인자)에서 실제로 포함되는지, vitest-run-limits.mjs includeSlow 칸이 meta.json에 남는지, 단위 시험이 그 판단을 고정하는지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음): 예) npm test · G4 명령이 30분짜리 설치 묶음 시험을 뜻하지 않게 돌게 됨, 기존 VITEST_INCLUDE_SLOW 사용처가 깨짐.
- 그 밖의 새 지적은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · release-bundle 실행. 읽기 · git diff · `npx vitest list` 만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3020-R1-, 파일:줄 · 문제 · 근거 · 제안. TP3020-01 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
