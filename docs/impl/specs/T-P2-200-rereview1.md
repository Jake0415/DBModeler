역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 1 지시서 docs/impl/specs/T-P2-200-fix1.md
작업: T-P2-200 재리뷰 1 — 범위 `2564fdf..236b7e0`(worktree t-p2-200)
모델 · effort: gpt-6.2-sol · medium
## 재리뷰 범위(CLAUDE.md 속도 규칙 1)
- 이전 지적 TP2200-01(권한 대상 public · 없는 역할 · superuser · 소유 계정 거부, 식별자 인용, SQL 전 거부) · 02(backoff false + delayMaxSec 거부) · 03(retryDelayMax 시작 검사 · 재설치 때 null) · 06(정상 종료 시험 Promise 제어, 함께 고침)이 고쳐졌는지 + 이번에 고친 부분만. apps/worker에 pg 의존 추가(잠금 파일 1줄)도 확인.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)만 막는 실패, 그 밖은 ‘후속 후보’. F-299 · F-300(04 · 05)은 지적하지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show · (필요하면) npx vitest run apps/worker만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2200-R). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done).
