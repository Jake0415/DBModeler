역할: collab
작업: T-P2-406kc 수정 4 — worktree t-p2-406kc(마지막 dc0f8d4)에서 이어서. 재리뷰 3(docs/impl/reviews/T-P2-406kc-rereview3.md, main 체크아웃에서 읽음)의 높음 1건(TP2406kc-R3-01)만 고친다.
모델 · effort: claude-opus-5-5 · high (수정 4)
## 조정자 판정
- 채택. run.ts 95줄: `await limit()`(SET LOCAL 응답 대기) 사이에 기한 만료 · 종료 신호로 503이 나간 뒤, SET LOCAL이 끝나면 다시 확인 없이 `tx.execute(q)`로 새 조회를 시작한다. `await limit()` 직후 · `tx.execute(q)` 직전에 `left()`(기한 · 종료 확인)를 다시 불러 넘었으면 던져서 트랜잭션을 되돌린다.
- 시험(RED 먼저): SET LOCAL 응답을 붙잡아 둔 채 취소(종료 신호) · 기한 만료 → 503 → 응답을 풀어도 다음 조회 문장이 실행되지 않고(가짜 execute 호출 수로 단언) 트랜잭션이 되돌려짐.
- 고친 곳 밖으로 넓히지 않는다.
## 검사
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/collab`
- 통합: `npx vitest run -c vitest.integration.config.ts apps/collab/test/integration/checkpoint.restore.test.ts apps/collab/test/integration/batch.import.test.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 4 · opus high · TP2406kc-R3-01’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
