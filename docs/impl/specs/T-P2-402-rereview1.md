역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P2-402 재리뷰 1 — 수정 1(0ff6146..f118653)
난이도: L4
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 이전 리뷰 원문 = docs/impl/specs/T-P2-402-fix1.md ‘리뷰 결과 원문’ 절 · T-P2-402.md · 설계 §13.1 · 목업 model.html fkPlan 864 ~ 865줄
검토 대상: worktree t-p2-402 · 범위 0ff6146..f118653
명령: `git diff 0ff6146..f118653`

**재리뷰 범위(속도 규칙)**: ① 이전 막는 실패 TP2402-01 ~ 05가 고쳐졌는가 ② 고친 부분만(04로 expect가 필수가 되며 바뀐 fkplan.test.ts 기대값 포함). 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패, 그 밖은 ‘followups 후보’. 이전 중간 06 · 07은 보지 않는다(F-280 · 281).
조정자 답(지적하지 않음): 시험 층 규칙으로 G1에서 trace:test · test:record 없음 · 300 엔터티 성능 · 참조 사본 수정 거부 · 갱신 크기 상한은 403 몫.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show · (필요하면) npx vitest run packages/model-doc만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP2402-R). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done).
