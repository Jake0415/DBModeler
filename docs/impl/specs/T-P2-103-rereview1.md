역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-103-fix1.md
작업: T-P2-103 재리뷰 1 — 범위 `f03ffed...ec7c679`(worktree t-p2-103). 속도 규칙 1: 이전 지적 TP2103-01 · 02가 고쳐졌는지 + 고친 부분만 본다. 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖의 새 지적은 '참고(followups)'로 따로 적는다.
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- TP2103-01: 같은 경로의 주소 변경(링크 · 뒤로/앞으로)에서 q · kind · src · sel이 상태로 복원되는지, 주소 ↔ 상태가 반복 갱신(무한 루프 · 기록 쌓임)되지 않는지, 시험이 이를 실제로 검증하는지.
- TP2103-02: 400이면 필터 유지 + 첫 쪽(cursor 없음)부터, 네트워크 · 5xx는 같은 위치 재시도 — 가짜 서버가 불량 cursor를 계속 거부하는 시험(사전 · 공통표준).
- 작업자 메모: StdCommonPage에도 주소 → 상태 한 방향 문제가 있을 수 있다고 함 — 확인해서 참고로 적는다(이번 수정의 회귀가 아니면 막는 실패 아님).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show만(필요하면 `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/dict-page.test.ts apps/web/test/dict-units.test.ts`).
보고: 첫 줄 통과 또는 치명 n · 높음 n, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2103-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송
