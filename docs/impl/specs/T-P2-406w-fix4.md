역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/specs/T-P2-406w-fix3.md, 재리뷰 원문 docs/impl/reviews/T-P2-406w-rereview3.md, docs/impl/specs/T-P2-406w.md 36줄(상태 알림 규칙 BH-model-028 · 033 · 037 · 431)
작업: T-P2-406w 수정 4 — worktree t-p2-406w(마지막 84f4b88)에서 이어서. 막는 실패 TP2406w-R3-01(높음 · 수정 3이 만든 회귀) 한 건만.
모델 · effort: claude-opus-5-5 · high (수정 4)
## 조정자 판정
- `refresh()`(apps/web/src/pages/model/collab/session.ts 454줄 부근)가 `state.lock`보다 `parked`를 먼저 처리해, 저장 실패 보관 편집이 남은 채 review · confirmed로 재연결하면 잠금 사유를 ‘서버 저장 실패’로 덮고 [다시 시도]를 보인다.
- 고칠 것: **잠금이 우선**한다. 잠김 상태면 안내 · 사유는 잠금 것(버전 잠김), [다시 시도]는 보이지 않음, 보관(held) · 송신 차단은 그대로 유지(보관 편집 안내는 잠금 안내와 함께 — 기존 잠김 + held 문구 규칙 그대로).
- 시험: 저장 실패 → 복구 알림 → 미확인 남은 채 끊김 → review(또는 confirmed)로 재연결 → 잠금 사유 · [다시 시도] 미표시 · 쓰기 0건 · held 유지.
- 고친 곳 밖으로 넓히지 않는다. RED → GREEN.
## 검사(수정 회차)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-collab-units.test.ts apps/web/test/model-collab-page.test.ts apps/web/test/model-page.test.ts`
- 커밋 메시지에 ‘수정 4 · opus high · TP2406w-R3-01’.
보고: 지적 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
