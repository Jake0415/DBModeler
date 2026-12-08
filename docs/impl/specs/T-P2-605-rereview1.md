역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-605-fix1.md, docs/impl/decisions/D-044-p2-605-assign-widen-test-seed.md
작업: T-P2-605 재리뷰 1 — 범위 `6375685...a3bb009`(worktree t-p2-605). 모델 gpt-6.2-sol · medium.
속도 규칙 1: 이전 지적 3건이 고쳐졌는지 + 고친 부분만 본다.
- [TP2605-01] 시드 감사 이력(같은 tx · act · 전 → 후 · 주체 e2e-seed)
- [TP2605-02] 시드 대상 DB 검사 — e2e-db-reset-lib 함수 재사용 + checkDbTarget(실제 접속 대상) · 다른 worktree DB 거부 · 개발 DB neodb 거부
- [TP2605-03] 지운 영역 할당을 '삭제된 영역' 칸으로 보이고 해제 가능, 새로 추가 불가
새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 '참고'. F-486 · 487은 다시 적지 않는다. worktree apps/web tsc 문제(F-397 환경)는 지적하지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · Playwright. 읽기 · git diff · 필요하면 `npx vitest run scripts/test/e2e-seed-user-areas.test.ts apps/web/test/user-panel-areas.test.ts`만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 이전 지적마다 고쳐짐/안 고쳐짐 + 근거. outcome: 막는 실패 0이면 succeeded.
