역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406w-fix3.md, 이전 재리뷰 원문 docs/impl/reviews/T-P2-406w-rereview2.md
작업: T-P2-406w 재리뷰 3 — 범위 `16865ba...84f4b88`(worktree t-p2-406w, 수정 3). **속도 규칙 1: TP2406w-R2-01이 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 조정자 원칙(증명 못 한 편집은 보관)을 넘는 새 요구는 참고로만.
모델 · effort: gpt-6.2-sol · high
## 중점
- save-failed 때 failHeld(ui − base)를 기억하고 복구 알림(readOnly:false)이 failHeld를 지우지 않는가. failHeld가 남은 채 끊기면 다음 자동 연결의 SyncStep2가 막히고 [다시 시도]에서만 보내는가. 그 편집을 담은 프레임 ACK로만 해제되는가.
- confirm 재귀 적용(2단계가 이전 2단계를 대신 확인)이 아직 ACK 안 된 편집을 저장됨으로 만들지 않는가.
- 회귀: 일반 끊김 재전송 경로 · 저장 실패 아닌 재연결 · 거부 · 잠금 경로가 그대로인가. failHeld가 실패 뒤 새 편집까지 보관하는 동작이 데이터 손실을 만들지 않는가.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406w-R3-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
