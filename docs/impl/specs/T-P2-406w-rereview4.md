역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406w-fix4.md, 이전 재리뷰 원문 docs/impl/reviews/T-P2-406w-rereview3.md
작업: T-P2-406w 재리뷰 4 — 범위 `84f4b88...88c95c9`(worktree t-p2-406w, 수정 4). **속도 규칙 1: TP2406w-R3-01이 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패.
모델 · effort: gpt-6.2-sol · high
## 중점
- refresh()에서 state.lock이 parked보다 먼저 처리돼 잠김이면 사유 = 버전 잠김 · retry false · [다시 시도] 미표시인가. held · 송신 차단은 유지되는가. 재연결 사유도 잠금이면 잠금 사유인가.
- 회귀: 잠금 없는 저장 실패 보관(parked) 경로의 문구 · [다시 시도]가 그대로인가.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406w-R4-). 30줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
