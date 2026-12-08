역할: contract
> 시험 층 규칙 6 우선 — trace:test · test:record 하지 않음.
먼저 읽기: 작업 지시서 docs/impl/specs/T-P2-CB1.md, 리뷰 원문 docs/impl/reviews/T-P2-CB1-review.md
작업: T-P2-CB1 수정 1 — 같은 worktree t-p2-cb1 · 브랜치에서 이어서. 리뷰(sol medium)의 치명 1 · 높음 2 + 같은 시험 중간 1을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 4건 모두 채택
- **01(치명)** apps/api/src/std-align/context.ts:128 openTermDocs — 호출자의 결재 문서 열람 판정(approvals.service.ts:381 `canUserSeeDoc`과 같은 조건)을 적용한 뒤 가장 먼저 올린 문서를 고르고, 볼 수 있는 문서가 없으면 `doc`을 생략한다(§13.2 존재 숨김). 모델은 보지만 문서는 못 보는 계정의 통합 시험(doc 없음)을 추가한다.
- **02(높음)** std-align.service.ts:298 — 최종 `applied`가 0이면(collab이 모두 재검토로 돌려도) `checkpointId: null`(계약 std-align-contract.ts:1387). collab이 before_bulk 시점 행을 남긴 상태에서도 null인지 시험.
- **03(높음)** std-align 통합 시험 같은 키 재요청: 시험 스텁 commit이 실제 저장 형태(change_batches.request_key · 감사 결과)를 남기게 해, 같은 키 재요청에서 RPC 호출 수 · 갱신 · 시점 행 수가 늘지 않고 같은 checkpointId를 돌려주는지 단언한다(시험 계획 §1 T4). 구현이 실제로 재생하지 못하면 구현도 고친다.
- **04(중간, F-636 같은 시험)** apps/worker/test/integration/judge.test.ts:641 — 판 2 투영(cand null)에서 시작해 판 3 전체 재구축 뒤 DB attr_idx.cand가 분해에서 못 찾은 단어인지 단언. 이 파일은 지난 허용(A) 범위 안에서만 고친다.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
## 검사(고친 범위만)
- npm run lint · npm run api:check · (typecheck는 F-397로 paths 우회 확인 결과를 보고)
- `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/std-align packages/api-client`
- 통합: std-align · worker judge 파일만
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · sed · 스크립트로 파일 쓰기 금지).
- 커밋 메시지에 ‘수정 1 · opus medium · TPCB1-01 ~ 04’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
