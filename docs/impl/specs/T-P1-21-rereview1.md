역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-21 재리뷰 1 — 수정 1(0bbc30f..c6c1820)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 이전 리뷰 원문 = docs/impl/specs/T-P1-21-fix1.md ‘리뷰 결과 원문’ 절 · T-P1-21.md · 목업 login.html + assets/app.js · docs/impl/trace/behaviors/login.json · D-027(덧붙임 1)
검토 대상: worktree t-p1-21 · 범위 0bbc30f..c6c1820
명령: `git diff 0bbc30f..c6c1820`

**재리뷰 범위(속도 규칙)**: ① 이전 높음 TP121-01 ~ 04가 고쳐졌는가 ② 고친 부분만. 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패, 그 밖은 ‘followups 후보’로 따로.
조정자 답(지적하지 않음): TP121-01(018 편집 보관)은 D-027 덧붙임 1로 P2 T-P2-406 fixme · 004 · 029 P4 fixme · 042는 기본 시작 화면(홈)으로 증명 · 002 · 011 실패는 T-P1-26 · 27이 고침 · DB_RESET_DIRS에 behaviors 추가는 조정자 지시 · vitest release-bundle 제외.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP121-R). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done).
