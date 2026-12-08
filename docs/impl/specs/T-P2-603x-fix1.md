역할: fe
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
작업: T-P2-603x 수정 1 — worktree t-p2-603w(마지막 44eab9a)에서 이어서. 리뷰(docs/impl/reviews/T-P2-603x-review.md, main 체크아웃에서 읽음)의 높음 2건을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정
- **01(높음) noFk 전달**: apps/web의 406w docView(docView.ts 62)가 관계 `noFk`(602m RelationSnap 선택 칸)를 읽지 않아 FK 제외 사유가 있는 관계도 화면에서 fkMiss 막음이 된다. 화면 검증 입력(liveItems → toDdlExtra)에 noFk가 보존되게 고친다(필요하면 docView 관계 항목에 noFk만 더함 — 다른 칸은 넓히지 않음). 시험: 부모 PK · 양쪽 물리명 있음 · FK 짝 없음 + noFk 사유 → 막음 0 / 사유 없음 → fkMiss 막음. 서버 쪽은 602s(model-check.ctx.ts 40 — toDdlExtra로 noFk 포함)가 처리하므로 고치지 않는다.
- **02(높음) 422 결과의 유효 범위**: 서버 422 detail.items(serverItems)를 **제출한 문서 리비전**에 묶고, 지금 리비전이 바뀌면 최신 화면 검증(머리 배지 수 · #pn-check 목록)을 보여 준다. 시험: 422 받음 → 편집으로 원인 고침 → 머리 배지 · 패널이 화면 검증 결과로 바뀜(예전 수 남지 않음) / 같은 리비전이면 422 항목 유지.
- 중간 03(시험 단언 강화)은 followups F-598로 보냈으니 고치지 않는다(02 시험을 쓰면서 함께 단언하면 그렇게 적는다).
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사(수정 회차)
- npm run typecheck(apps/web은 `npx tsc -p apps/web --noEmit`도) · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-confirm-wire.test.ts apps/web/test/model-confirm-units.test.ts apps/web/test/model-confirm-panel.test.ts apps/web/test/model-page.test.ts apps/web/test/model-collab-page.test.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 1 · opus medium · TP2603x-01 · 02’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
