역할: be
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/specs/T-P2-406kb-fix1.md, 재리뷰 원문 docs/impl/reviews/T-P2-406kb-rereview1.md(main 체크아웃 D:/project/DBModeler 경로에서 읽음)
작업: T-P2-406kb 수정 2 — worktree t-p2-406kb(마지막 ea3423a)에서 이어서. 재리뷰 1의 높음 2건(TP2406kb-R1-01 · R1-02)을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정 — 2건 채택
- **R1-01(01의 남은 빈틈)** 지문 계산 전에 선택 키를 **중복 제거 + 정렬**한다(rules checkpointRestoreRequestKey의 정규화와 같은 규칙). 순서 · 중복만 바꾼 재시도 = 200 replayed, 다른 키 집합 = 409를 통합 시험으로 단언한다.
- **R1-02(수정 1이 만든 회귀)** 어댑터: **기한 초과만** 결과 불명(unknown timeout)으로 처리하고, 기한 전에 본문 읽기가 실패하면 이미 받은 상태 코드로 기존 분류(failed(status) — 가져오기 500 SERVER_INTERNAL + detail.collabStatus 등)를 유지한다. 단위 시험: 423 헤더 뒤 연결 끊김 → failed(423), 본문 지연 → unknown(timeout).
- 중간 R1-03(checkpoints-core.test.ts 공통 입력에 fingerprint 빠짐)은 같은 파일이라 함께 고친다(공통 입력에 지문 · audit.after.fp 전달 단언). 고치지 못하면 F-592로 남긴다.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사(수정 회차)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/model-checkpoints apps/api/test/model-imports`
- 통합: model-checkpoints.test.ts · model-imports.test.ts · model-imports.collab.test.ts 파일만
- 커밋 메시지에 ‘수정 2 · opus medium · TP2406kb-R1-01 · 02’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
