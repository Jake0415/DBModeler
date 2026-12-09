역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F25-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F25-fix1.md, 목업 docs/ux/mockups/import-excel.html 726 ~ 736
작업: T-P2-G6F25 수정 2 — 같은 worktree · 브랜치(t-p2-g6f25 · Jake0415/t-p2-g6f25, 마지막 214df0a3)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. **명령은 한 줄짜리 단순 명령만(heredoc · 긴 && 묶음 금지), 파일 수정은 Edit/Write 도구로.**

## 조정자 판정
| 지적 | 판정 |
|---|---|
| R1-02(높음 · 회귀) — 이름 접두(가장 긴 것)로 엔터티를 찾아 `고객`의 `이력.주소`를 `고객.이력 지우기`로 보이고 선택하면 `고객`의 속성 id가 감(importRules.ts editedGroups) | **고친다** — 이름 문자열로 엔터티를 추측하지 않는다. **entityId → 엔터티 이름**을 id로만 찾는다(가져오기 결과 · 계획의 엔터티 항목 id, 또는 완료 화면이 이미 가진 엔터티 목록). id로 못 찾으면 **자르지 않은 원래 항목 이름 그대로**. 체크박스 이름과 보내는 id가 같은 엔터티임을 시험으로: `고객` · `고객.이력` 둘 다 가져온 뒤 `고객`의 `이력.주소`만 고침 → ‘고객 지우기’ · 보내는 id = 고객 묶음 |
| R1-06(중간) — 속성 논리명만 바뀌어도 비교 창이 컬럼명 · 타입을 반복(app.js 1775는 논리명 변경을 따로) | 넘김(F-774) |
## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/import-excel-g6f06.test.ts apps/web/test/import-excel-page.test.ts` · E2E `npx playwright test e2e/behaviors/std-import-g6b14-b.spec.ts -g 078 --workers=1`(여유 메모리 6GB 이상일 때)
- RED → GREEN 증거. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 고친 파일 · 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
