역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406kb-fix2.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-406kb-rereview1.md
작업: T-P2-406kb 재리뷰 2 — 범위 `ea3423a...a7635ea`(worktree t-p2-406kb, 수정 2). **속도 규칙 1: TP2406kb-01 · 02가 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 01: 요청 지문(SHA-256 — 시점 id 정규형 · mode · keys · baseSeq)이 묶음 감사 after.fp로 같은 트랜잭션에 남고, 공용 멱등 기록 없이 DB 복구할 때 대조되어 같으면 200 replayed · 다르거나 감사 행 없으면 409 CONFLICT_DUPLICATE인지. 지문이 결정적인지(keys 정렬 · 중복).
- 02: collab-apply.client.ts 기한이 본문 읽기까지 유지되고, 본문 지연 → 결과 불명 → request_key 확인(커밋 200 · 없음 503)인지. import · restore 기존 호출 회귀 없음.
- 조정자 결정(지적하지 않음): F-586(시험 직접 단언 일부는 이번에 보강됨). 실제 collab 통합 · collab이 audit.after를 그대로 쓰는지 확인은 406kc 병합 뒤 별도 회차.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406kb-R2-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
