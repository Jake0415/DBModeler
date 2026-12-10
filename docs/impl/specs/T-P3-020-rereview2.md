역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-020-review.md(맨 끝 ‘재리뷰 1’ 절), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-020-fix2.md
작업: T-P3-020 재리뷰 2 — `git diff 7aa9019b..f10e6eb7`(수정 2만). worktree t-p3-020.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1 — 이 범위만)
- TP3020-R1-01 고쳐졌는지: package.json test:coverage가 release-bundle을 제외하는지, 기본 설정으로 vitest를 도는 다른 스크립트에 빠진 곳이 없는지, 추가한 고정 시험이 그 규칙을 잡는지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · release-bundle 실행. 읽기 · git diff · `npx vitest list`만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3020-R2-, 파일:줄 · 문제 · 근거 · 제안. TP3020-R1-01 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
