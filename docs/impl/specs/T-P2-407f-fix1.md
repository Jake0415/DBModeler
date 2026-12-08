역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 작업 지시서 docs/impl/specs/T-P2-407f.md, 리뷰 원문 docs/impl/reviews/T-P2-407f-review.md
작업: T-P2-407f 수정 1 — worktree t-p2-407f(브랜치 Jake0415/t-p2-407f, 마지막 08c14c4)에서 이어서. 리뷰(sol medium)의 높음 2건.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 둘 다 채택
- **01** ImportExcelPage.tsx:53 — `?area=` · `?system=`이 서로 다른 시스템을 가리킬 때의 동작(목업 app.js 984 · 990):
  - 두 값의 조회 범위 검사는 각각 그대로 한다.
  - 조회가 끝난 뒤에는 확인된 영역이 속한 시스템을 고른다.
  - 주소로 지정한 영역이 대상 후보에 남아야 한다.
- **02** ImportExcelPage.tsx:59 — 영역 조회 오류 처리:
  - 영역 404는 지금처럼 무시한다(목업과 같음).
  - 그 밖의 영역 조회 오류(일반 403 · 401 · 500)는 CatalogFail로 넘긴다.
- 중간 03(정상 경로 시험이 시스템 이름만 단언)은 F-551로 보냈다. 01을 고치면서 영역 선택 단언을 넣게 되면 함께 넣어도 된다.
- 실패하는 시험 먼저(RED) → 고침(GREEN).
## 검사(고친 범위만)
- npm run typecheck · `npx tsc -p apps/web --noEmit` · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/import-excel-page.test.ts`
- 커밋 메시지에 ‘수정 1 · opus medium · TP2407f-01 · 02’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 수 · RED→GREEN → worker_done.
