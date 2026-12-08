역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-501.md, 재리뷰 1 원문 docs/impl/reviews/T-P2-501-rereview1.md
작업: T-P2-501 재리뷰 2 — 범위 `1ed7b9e...0d27a64`(worktree t-p2-501, 수정 2 — judge-store · 통합 시험만). **속도 규칙 1: 재리뷰 1의 막는 실패 3건(TP2501-04 일부 · 06 일부 · R1-01)이 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적는다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 04: markJudgeHead가 버전 행을 FOR SHARE로 잠그고, 유효 원본을 확인한 뒤 같은 트랜잭션에서 조건부 UPDATE를 하는지. 트랜잭션 안에서 부를 때 저장점을 쓰는지. 제출 경합 시험.
- 06: 상태 필터를 없앤 뒤 제외 코드(OK · T-DONE · T-GONE · X-EX · X-NA)가 정말 분해와 무관한지, 빠지는 행은 없는지.
- R1-01: 반영 기준은 fresh(또는 state 없음)일 때만 올라가고, stale · failed · building은 상태만 바꾸는지. 같은 기준으로 재구축할 수 있는지. 오래된 작업의 표시는 계속 거부되는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 막는 실패 n 또는 통과. 세 지적마다 고침 / 안 고침 + 근거. 새 지적은 [ID] 심각도 · 파일:줄(접두 TP2501-R2-). 30줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
