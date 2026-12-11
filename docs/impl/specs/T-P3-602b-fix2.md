역할: be
작업: T-P3-602b 수정 2 (재리뷰 1: 수정 1이 만든 회귀 높음 2)   모델 · effort: claude-opus-5-5 · medium
worktree: t-p3-015b(95b7e23e에 이어서)
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** 다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. main 체크아웃의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다. **`VITEST_MAX_FORKS=2`**. 시험 먼저 → RED → GREEN. packages/** 금지.

1. **[R1-01] std-align/context.ts:163** — 표준 맞추기 목록이 다른 시스템 전용 신청을 wait_term 후보로 내놓는데, 수정 1부터 그 후보로 미리보기 · 적용하면 no_doc이 된다. 목록의 F-610 후보에도 같은 범위(열람 권한 + 항목의 시스템 범위)를 적용해 목록 · 미리보기 · 적용이 같은 조건 하나를 쓰게 한다. 그 조건을 단언하는 시험.
2. **[R1-02] std-align/context.ts:109** — 공통 용어가 다른 시스템 전용 도메인에 이어진 경우, 분석은 그 용어를 제안하고(도메인만 가림) 반영은 no_term이다. 분석에서 제안한 것은 반영도 받도록 용어 선택 기준을 하나로 맞춘다(권장: 용어는 남기고 도메인만 적지 않은 것으로 — 이름 · 물리명은 반영되고 타입은 그대로). 분석 → 반영을 잇는 시험.

검사: typecheck · lint · 바꾼 범위 vitest · term-wizard · std-align 통합. 보고 → worker_done(RED→GREEN · 수 · 커밋 해시).
