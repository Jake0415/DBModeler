역할: fe
작업: T-P3-015b 수정 2 (재리뷰 1: 남은 2건)   모델 · effort: claude-opus-5-5 · medium
worktree: t-p3-015b(736b3f74). 규칙은 수정 1 지시서와 같다(명령 한 줄 · heredoc · sed -i 금지 · 파일 수정은 Edit/Write · VITEST_MAX_FORKS=2 · npm install 금지 · 다른 브랜치 합치지 않기 · `/usage-credits` 금지).

## 고친다
1. **[02] xdiff.ts:22** — 저장 직전 비교에 **xDiff 후보 목록**도 넣는다. 창을 연 뒤 동료가 다시 가져와 후보만 바뀌면 그 행은 쓰지 않고(후보도 지우지 않고) 새 후보로 다시 고르게 한다.
2. **[03] DefTableDialog.tsx:83** — 충돌이 4건 이상이어도 **사용자에게 보여 준 칸만** 저장 기준을 갱신한다(또는 모든 충돌 칸의 현재 값을 표 안에서 보인다). 못 본 칸이 다시 저장으로 덮이지 않게.
시험 먼저 → RED → GREEN. 검사: typecheck · lint · 바꾼 시험 vitest · E2E p3cov 487 · 489만(`--workers=1`). 보고 → worker_done: 결과 · RED→GREEN · 수 · 커밋 해시.
