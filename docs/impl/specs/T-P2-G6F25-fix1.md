역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F25-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F25.md(**덧붙임 1은 하지 않는다 — D-087 덧붙임 1로 G6F24 쪽에서 함**), 목업 docs/ux/mockups/approvals.html 588 ~ 590 · 625 ~ 626 · assets/app.js 1772 ~ 1773 · import-excel.html 726 ~ 736(목업 = 사양)
작업: T-P2-G6F25 수정 1 — 같은 worktree · 브랜치(t-p2-g6f25 · Jake0415/t-p2-g6f25, 마지막 a525b337)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. **명령은 한 줄짜리 단순 명령만(heredoc · 긴 && 묶음 금지), 파일 수정은 Edit/Write 도구로.**

## 조정자 판정
| 지적 | 판정 |
|---|---|
| 01(높음) — 엔터티명 · 테이블명 · 설명만 바뀐 change 행에서 전 값이 안 보이고 비교 창 전 · 후가 같음(SnapItemsTab.tsx 154 · modelDocRules.ts 96 · 105 ~ 120) | **고친다** — 사본 항목 묶음 머리에 엔터티명 · 테이블명 전 값(목업 approvals.html 588 ~ 590 · app.js 1772 ~ 1773), 비교 창은 was에 들어온 바뀐 칸의 실제 전 · 후(625 ~ 626). 시험: 엔터티명만 · 설명만 바뀐 행 |
| 02(높음) — 속성만 고친 엔터티 이름을 첫 마침표에서 잘라 `고객.이력` → `고객 지우기`(importRules.ts 296) | **고친다** — entityId로 확인한 엔터티 이름(가져오기 결과의 엔터티 행 · 계획 항목에서 찾기, 못 찾으면 잘라 내지 말고 원래 이름 그대로). 시험: 엔터티명에 마침표 · 속성만 응답에 있는 경우 |
| 04(중간) — 요약 수가 표 행 수와 다름(Done.tsx 24) | **함께 고친다**(02와 같은 묶음 기준) |
| 03(중간) — 기준 사본 조회 실패 캐시가 필요 없는 행까지 가림 | 넘김(F-772) |
| 05(중간) — was · 기준 사본 섞인 응답 · 엔터티 한 행 선택 때 itemId 전부 단언 시험 없음 | 넘김(F-773) |
## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/approvals-model.test.ts apps/web/test/import-excel-g6f06.test.ts apps/web/test/import-excel-page.test.ts` · E2E `npx playwright test e2e/behaviors/std-import-g6b14-b.spec.ts -g 078 --workers=1`(여유 메모리 6GB 이상일 때)
- RED → GREEN 증거(01 · 02 · 04). 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · 목업 근거 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
