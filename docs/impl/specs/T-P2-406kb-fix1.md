역할: be
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: 지시서 docs/impl/specs/T-P2-406k.md § 406kb · docs/impl/specs/T-P2-406kb.md, 리뷰 원문 docs/impl/reviews/T-P2-406kb-review.md(main 체크아웃 D:/project/DBModeler 경로에서 읽음)
작업: T-P2-406kb 수정 1 — worktree t-p2-406kb(마지막 074ea6e)에서 이어서. 리뷰(sol medium, 범위 a639e92...074ea6e)의 높음 2건(TP2406kb-01 · 02)을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 막는 실패 2건 채택
- **01**: 공용 멱등 기록이 없을 때 DB 복구(묶음 행의 request_key로 찾기)도 **요청 지문**(시점 id · mode · keys 등 본문 정규화 해시)을 대조한다. 같은 키 + 같은 지문 = 200 replayed, 같은 키 + 다른 지문 = 409 CONFLICT_DUPLICATE(조각 그대로). 지문을 어디에 둘지(묶음 감사 after · 기존 칸)는 정해도 되지만 **마이그레이션 · 공용 패키지는 바꾸지 않는다** — 기존 칸으로 안 되면 고치지 말고 `orca orchestration ask`로 묻는다. 시험: 공용 기록을 지운 상태에서 같은 요청 200 · 시점이나 본문을 바꾸면 409.
- **02**: collab-apply.client.ts(공용 어댑터)의 기한을 **응답 본문을 다 읽을 때까지** 유지한다. 헤더 뒤 본문이 늦어도 기한이 지나면 결과 불명으로 처리해 request_key로 커밋 여부를 확인하고, 커밋이 있으면 200 · 없으면 재시도 가능한 503. 기존 import · restore 호출도 같은 어댑터를 쓰므로 그 회귀 시험을 함께 돌린다.
- 중간 03(통합 시험이 묶음 · 변경 행 · 감사 행을 직접 단언하지 않음)은 followups F-586. 고치지 않는다(같은 시험 파일을 고치는 김에 묶음 · 변경 행 한 번 기록 단언을 더해도 됨). 실제 collab 연동 통합 회차는 406kc 병합 뒤 따로 보낸다(회차로 세지 않음).
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사(수정 회차)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/api/src/model-checkpoints apps/api/src/model-imports apps/api/test/model-checkpoints*`(있는 경로만)
- 통합: model-checkpoints · model-imports(import · restore) 통합 파일만
- 커밋 메시지에 ‘수정 1 · opus medium · TP2406kb-01 · 02’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
