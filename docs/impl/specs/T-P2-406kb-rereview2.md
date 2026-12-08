역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406kb-fix2.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-406kb-rereview1.md
작업: T-P2-406kb 재리뷰 2 — 범위 `ea3423a...a7635ea`(worktree t-p2-406kb, 수정 2). **속도 규칙 1: TP2406kb-R1-01 · R1-02(및 원래 01 · 02)가 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패.
모델 · effort: gpt-6.2-sol · medium
## 중점
- R1-01(01): 지문 계산 전 선택 키 중복 제거 + 정렬 — 순서 · 중복만 바꾼 재시도 200 replayed, 다른 집합 · 시점 · mode · baseSeq 409 CONFLICT_DUPLICATE.
- R1-02(02 회귀): 기한이 끊은 경우만 unknown(timeout), 기한 전 본문 읽기 실패는 받은 상태로 기존 분류(가져오기 500 SERVER_INTERNAL + detail.collabStatus 등) 유지. 타이머 해제 위치.
- R1-03(중간)도 고쳤다고 보고 — 짧게 확인만.
- 조정자 결정(지적하지 않음): F-586. 실제 collab 통합 · collab이 audit.after(fp 포함)를 그대로 쓰는지 확인은 406kc 병합 뒤 별도 회차.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406kb-R2-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
