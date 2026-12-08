역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-602a-fix1.md
작업: T-P2-602a 재리뷰 1 — 범위 `43f51be...93d2db1`(worktree t-p2-602a). 모델 gpt-6.2-sol · medium.
속도 규칙 1: 이전 지적 [TP2602a-01] 높음(열린 신청을 항목 종류로 구분 — std-judge.ts openTerm)이 고쳐졌는지 + 고친 부분만 본다. 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖은 '참고'로.
F-483 · 484 · 485(이전 중간 02 · 03 · 04)는 602a2로 넘겼으니 다시 적지 않는다. worktree typecheck 실패(F-397)는 환경 문제.
금지: 파일 수정 · 커밋 · npm install · 시험 전체 실행. 읽기 · git diff · 필요하면 `npx vitest run packages/rules/test/std-judge.test.ts`만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, [TP2602a-01] 고쳐짐/안 고쳐짐 + 근거. outcome: 막는 실패 0이면 succeeded.
