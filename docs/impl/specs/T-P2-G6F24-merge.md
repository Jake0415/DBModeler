역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 결정 D:/project/DBModeler/docs/impl/decisions/D-087-p2-g6f24-adopt-space-gram.md(덧붙임 1 포함), 재리뷰 2 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F24-rereview2.md, 목업 docs/ux/mockups/model.html 1660 ~ 1663
작업: T-P2-G6F24 병합 충돌 해소 + 공백 조각(D-087) — 같은 worktree · 브랜치(t-p2-g6f24 · Jake0415/t-p2-g6f24, 마지막 2a53d9dc).
모델 · effort: claude-opus-5-5 · medium (충돌 해소 — 회차 아님)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/be.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. **명령은 한 줄짜리 단순 명령만(heredoc · 긴 && 묶음 금지), 파일 수정은 Edit/Write 도구로.**

## 할 일
1. `git merge --no-edit main` — 충돌 3 파일: apps/web/src/pages/model/ModelPage.tsx · dict/DictTab.tsx · dictPort.ts(main에 먼저 들어간 G6F09 · G6F08 · G6F25 이전 변경과 겹침). **양쪽 변경을 모두 살린다**(main 쪽 동작을 지우지 말 것). 풀 수 없는 의미 충돌이면 멈추고 묻는다.
2. **공백 조각(F-771 · TPG6F24-R2-01)**: dictPort.ts에서 공백 낀 두 글자 조각을 빼지 말고 **양끝 공백을 뗀 글자(비면 건너뜀)로 조회**하고, 합친 뒤 **원래 두 글자 조각을 이름에 그대로 포함하는지 다시 거르는** 조건은 유지(목업 1662). 시험(RED → GREEN): 공백 허용에서 `객 번` → `고객 관리` 포함 · `고객 번호` → `객체유형` 제외 유지.
## 검사(G1)
- `npm run typecheck`(main dist가 이제 match를 모르면 F-397 임시 tsconfig 방식, 보고에 적기) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model apps/web/test/model-dict-port-g6f24.test.ts apps/api/test/dict packages/rules/test/dict-search.test.ts`
보고 → `worker_done`: 충돌 파일별 해소 방식 · 고친 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
