역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 작업 지시서 docs/impl/specs/T-P2-505w.md, 리뷰 원문 docs/impl/reviews/T-P2-505w-review.md
작업: T-P2-505w 수정 1 — 같은 worktree · 브랜치(t-p2-505w, 마지막 ad9ae6e)에서 이어서. 리뷰(sol medium)의 높음 4건 + 같은 시험 파일 중간 1건.
모델 · effort: claude-opus-5-5 · medium (수정 1)
쓰기 범위 추가: `e2e/behaviors/standardize.spec.ts`(T-P2-504 선례 — 이 파일만. `support.ts` · fixtures는 고치지 않음).
## 조정자 판정 — 모두 채택
- **01(높음)** FlowBand.tsx:55 — 진행 띠의 같은 화면 링크([검수 기준 위반 보기] f=rule · [표준 맞추기에서 반영] f=todo)가 기존 칩 변경 동작을 타서 칩 · 표시 행이 실제로 바뀐다(목업 app.js 1878 ~ 1890). 시험: 누른 뒤 칩 · 행 단언.
- **02(높음)** StandardizePage.tsx:246 — [닫기] 뒤 초점은 **활성 칩 먼저**, 없을 때만 첫 칩(BH-054 · 목업 standardize.html 132). 시험: [전체]가 아닌 칩이 활성인 상태에서 닫기.
- **03(높음)** band.ts:44 — 엔터티 수는 판정 행이 아니라 **모델 기준 엔터티 수**(목업 app.js 1863 ~ 1865). 화면에 모델 엔터티 수가 없으면 이미 있는 조회(버전 · 모델 요약 등 web에서 쓸 수 있는 API)로 얻고, 없으면 고치지 말고 보고(계약 몫). 시험: 판정 행이 없는 등록 엔터티가 있을 때 단계 ①이 아님.
- **04(높음)** BH-standardize-054 · 060은 verify e2e — `e2e/behaviors/standardize.spec.ts`에 띠 표시 · 숨김(판정 만드는 중 · 실패 · 과거 판은 만들 수 있는 것만), 닫은 뒤 초점, 용어 신청 · 후보 등록 선택 시 [선택 적용] 보조를 단언한다. E2E에서 DB 직접 insert 금지(API · 화면 · 시드만). 만들 수 없는 상태는 skip · fixme 없이 보고 목록에.
- **05 함께 고침(중간, 같은 시험 파일)** band-page.test.ts:104 — 승인 띠와 진행 띠 버튼이 함께 보이는 조건에서 두 버튼의 primary 상태 단언.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
- 앞서 보낸 계약 요청 답(F-636 · F-637 — 이번에 고치지 않음)은 그대로다.
## 검사(수정 회차)
- npm run typecheck · `npx tsc -p apps/web/tsconfig.json --noEmit` · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/standardize`
- `npx playwright test e2e/behaviors/standardize.spec.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로. 커밋 메시지에 ‘수정 1 · opus medium · TP2505w-01 ~ 05’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
