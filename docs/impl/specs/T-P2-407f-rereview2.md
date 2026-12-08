역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-407f-fix2.md, 이전 재리뷰 원문 docs/impl/reviews/T-P2-407f-rereview1.md
작업: T-P2-407f 재리뷰 2 — 범위 `b4f48ab...0d5ff93`(worktree t-p2-407f, 수정 2 커밋). **속도 규칙 1: 이전 지적(TP2407f-01 남은 부분 · R1-01 · R1-02 · R1-03)이 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖은 ‘참고(followups)’로 분리한다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- R1-01: 세션이 바뀌면 useMe가 시스템 목록 캐시를 바로 지운다. 이전 계정의 시스템 이름이 한 번도 그려지지 않는가. 다른 catalog를 지우고 다시 읽는 규칙이 다른 화면(DDL TP2703-03 등)을 깨지 않는가.
- R1-02: role=menu · menuitem. 목록 도착 뒤 첫 항목으로 초점이 가는가. ↓ · ↑ · Home · End가 동작하는가.
- R1-03: openedSystem 문맥 — 기본 시스템 · 영역 주소에서 현재 시스템 강조 · aria-current가 맞는가.
- 01: 두 조회 판정이 끝나야 화면이 열리는가. 403을 먼저 보이는가.
- 회귀: SessionGate · Shell을 바꿨으므로 로그인 · 세션 만료 · 다른 화면 흐름이 깨지지 않는가.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2407f-R2-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
