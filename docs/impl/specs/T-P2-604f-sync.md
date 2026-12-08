역할: fe
작업: T-P2-604f main 반영(회차 아님) — 같은 worktree · 브랜치(t-p2-604f, 마지막 f5fbf1b). 재리뷰 4 통과. 조정자 병합에서 `apps/web/src/pages/model/recover/keep.ts` 충돌이 났다(main의 T-P2-406r2 수정 2 · 3 — 8b8a94d · beb7678: 잡은 항목 = 트랜잭션이 실제로 바꾼 키 · 덮기 행 서명에 보관값).
모델 · effort: claude-opus-5-5 · high
## 할 일
- `git merge main`(rebase 금지) → keep.ts 충돌을 **두 쪽 동작을 모두 살려** 푼다: main의 406r2 규칙(touched = transaction.changed 키 · 서명에 보관값)과 604f의 D-066 막힘(결재 중 사본 get · list · compare 막기). 한쪽을 지우지 않는다.
- 동작을 새로 넓히지 않는다. 판단이 갈리면 고치지 말고 보고.
## 검사
- npm run typecheck · `npx tsc -p apps/web/tsconfig.json --noEmit` · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model apps/web/test/model-confirm apps/web/test/model-recover-page.test.ts apps/web/test/model-recover-block-tx.test.ts`(경로가 다르면 recover · model-confirm 관련 시험 전부)
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로. 병합 커밋 메시지에 ‘main 반영 · keep.ts 충돌 해결’.
보고: 충돌 해결 방법(두 규칙이 각각 어디서 살아 있는지) · 병합 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 → worker_done.
