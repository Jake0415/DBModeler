역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 수정 1 지시서 docs/impl/specs/T-P2-G6F36-fix1.md, 재리뷰 docs/impl/reviews/T-P2-G6F36-rereview1.md
작업: T-P2-G6F36 수정 2 — 재리뷰 높음 2건(이전 지적 01 · 02가 덜 고쳐짐)
난이도: L3 (제품 · E2E — 수정 5회까지)
모델 · effort: claude-opus-5-5 · medium   회차: 수정 2
worktree: 기존 t-p2-g6f36(환경 준비됨). db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 고칠 것(막는 실패)
1. **TPG6F36-R1-01 (높음)** apps/web/src/pages/model/views/useModelG.tsx 148줄: 판정 불일치 뒤 재조회가 계속 예외로 끝나면 `dataUpdateCount`가 늘지 않아 폴링이 멈추지 않는다. 고침: 5회 상한에 **실패한 조회도 센다**(예: 시도 횟수를 따로 세거나 errorUpdateCount 포함). 단위 시험 RED→GREEN(재조회가 계속 실패해도 5회 뒤 멈춤).
2. **TPG6F36-R1-02 (높음)** e2e/behaviors/model-g6b07-b.spec.ts 1093줄 [BH-model-522]: 노드 전체 글자에서 ‘되돌림’을 찾아 제목이 틀려도 속성명 ‘되돌림번호’만으로 통과한다. 고침: 두 화면 각각에서 **엔터티 제목 요소**와 **속성 이름 요소**를 따로 찾아 정확한 글자(exact)로 비교.

## 범위
- useModelG.tsx · 그 단위 시험 · model-g6b07-b.spec.ts만.

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-tree-g6f09.test.ts <새 단위 시험>` · `npx playwright test e2e/behaviors/model-g6b07-b.spec.ts -g "BH-model-522"`. 출력은 파일로 받아 `grep -a`로 요약만. 시도는 3번 · 30분 안에서(Playwright 실행 시간 제외).
보고 → `worker_done`: 지적별 고친 파일 · 줄, RED→GREEN, 명령별 통과/실패/건너뜀 수, 커밋 해시.
