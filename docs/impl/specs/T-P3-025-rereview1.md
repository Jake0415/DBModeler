역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-025-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-025-fix1.md, 결정 D-093 · D-091(단언 약화 금지)
작업: T-P3-025 재리뷰 1 — `git diff a7f79773..66402f53`(수정 1만 — a7f79773은 main 병합). worktree t-p3-025.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3025-01: s18-first-standardize.spec.ts 542 부근 Promise.any — 적용 창이 뜨면 gaps에 실패로 남고 최종 판정이 실패하는지, 둘 다 없으면 30초 안에 실패하는지(Promise.any가 둘 다 거절일 때 AggregateError로 실패 — 조용히 통과 없음).
- TP3025-02: std-import-g6b14-b 070(첫 클릭 전 B 물리명 반영 대기)과 req-g6b16-c ST-R07(표준 ≥ 1 · 사전에 있음 0 · #head-stale 숨김 순서 대기)이 **그 단언에서** 원인을 다루는지, 대기만 늘려 제품 차이를 가리지 않는지, 기대값이 그대로인지.
- TP3025-03: scripts/trace-test.mjs gitRun — git 실패 · 실행 오류를 meta.gitErrors에 남기고 시작 때 status 실패면 거부, trace-check end 관문이 metaGitProblems로 막는지. 조정자 추가: end 관문(G6 · G7)에서 meta.vitestLimits.includeSlow !== true면 실패(metaVitestLimitProblems) — meta가 없거나 옛 run 기록일 때도 실패로 보는지. 단위 시험 trace-test-git.test.ts가 이 경우들을 덮는지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3025-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
