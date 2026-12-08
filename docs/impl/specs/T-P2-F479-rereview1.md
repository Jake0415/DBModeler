역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-F479.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-F479-review.md
작업: T-P2-F479 재리뷰 1 — 범위 `f26405e...6a19134`(worktree t-p2-f479, 수정 1 — 시험만 바꿈). **속도 규칙 1: 이전 지적 TP2F479-01이 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적는다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 큐 진입점(runTableDefQueue)에서 pg_terminate_backend로 실제 단절을 주입하는 방식이 결정적인지.
- broken 전달 제거 · 작성 직후 검사 제거 때 시험이 실패하는지(RED 근거).
- 임대 회수(다음 큐 실행 stale → failed) 단언이 맞는지.
- 다른 시험과 상태를 공유해 간섭하지 않는지(queued 비우기).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, TP2F479-01 고침 / 안 고침 판정 + 근거, 새 지적은 [ID] 심각도 · 파일:줄(접두 TP2F479-R1-). 30줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
