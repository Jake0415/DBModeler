역할: fe
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
작업: T-P2-406r 수정 5(마지막 회차) — worktree t-p2-406r(마지막 4c6ac75)에서 이어서. 재리뷰 4(docs/impl/reviews/T-P2-406r-rereview4.md, main 체크아웃에서 읽음)의 치명 2(TP2406r-R4-01 · R4-02 — 수정 4의 covered() 회귀)를 고친다. R3-01 · R3-02는 고침 확인됨.
모델 · effort: claude-opus-5-5 · high (수정 5 — 이번에도 막는 실패가 남으면 조정자가 직접 결정한다)
## 조정자 판정 — 두 건 채택 · ‘덮였다(covered)’의 정의를 고친다
- 원인: `covered()`가 ‘사본 내용 = 화면’만 본다. 복구 사본의 의미는 **(기준본, 내용) 쌍**이라 기준본이 바뀌었거나(부분 ACK — R4-01) 그 사본이 지워지는 중이면(R4-02) 화면을 복구할 수 없다.
- 새 정의(이것만 쓴다): `covered()` = ① 저장소의 이 탭 사본이 있고 ② **삭제 예약 · 진행 중이 아니며** ③ 사본 내용 = 지금 화면 ④ **사본 기준본 = 지금 세션의 서버 기준본**(같은 서명 방식). 하나라도 아니면 ‘덮이지 않음’ → 최신 (서버 기준본, 화면)으로 다시 보관하고, 이동은 그 쓰기가 성공한 뒤에만.
- 큐 순서: 삭제가 큐에 있으면 다시 보관 쓰기는 **그 삭제 뒤**에 넣는다(삭제가 새 사본을 지우지 않게 — 삭제는 ‘그 시점에 들고 있던 사본 id/세대’만 지운다). 이동 전 판정은 큐가 비워진(또는 내 쓰기가 끝난) 뒤에 한다.
- 닫기 경로(destroy): 세션이 닫히기 전에 (서버 기준본, 화면)을 떠 두고, `!confirmedAll() && !covered()`이면 그 값을 큐(삭제 뒤)에 쓰기로 넣는다.
- 시험(RED 먼저): R4-01 (X=0, Y=0) → Y=1 → X=1 → X=0 · 보관 → Y=1 · X=1만 ACK → 이동 시 다시 보관(기준본 X=1) → 마지막 X=0 실패 가정 시 복구 비교에 X 있음. R4-02 A 사본 → 최종 ACK로 삭제 시작 → B → A 편집 · B만 ACK → 이동은 새 사본 쓰기 뒤 · 삭제가 새 사본을 지우지 않음 · 닫기 경로 같은 순서. 기존 R2-01 · R3-01 · R3-02 시험 그대로 통과.
- keep.ts와 그 시험(필요하면 서버 기준본 서명을 읽는 최소 연결) 밖으로 넓히지 않는다.
## 검사(수정 회차)
- npm run typecheck(`npx tsc -p apps/web/tsconfig.json --noEmit`도) · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-recover-units.test.ts apps/web/test/model-recover-page.test.ts apps/web/test/model-collab-page.test.ts apps/web/test/model-collab-units.test.ts apps/web/test/model-page.test.ts apps/web/test/model-confirm-wire.test.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 5 · opus high · TP2406r-R4-01 · 02’.
보고: 지적마다 고침 / 안 고침(근거) · covered 새 정의가 들어간 줄 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
