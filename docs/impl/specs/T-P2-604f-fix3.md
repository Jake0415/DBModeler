역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 수정 2 지시서 docs/impl/specs/T-P2-604f-fix2.md, 재리뷰 2 원문 docs/impl/reviews/T-P2-604f-rereview2.md, 결정 docs/impl/decisions/D-066-p2-604f-hidden-recover-copy.md
작업: T-P2-604f 수정 3 — 같은 worktree · 브랜치(t-p2-604f, 마지막 21fbf82)에서 이어서. 재리뷰 2(sol medium)의 치명 1건.
모델 · effort: claude-opus-5-5 · **high** (수정 3)
## 조정자 판정
- **R2-01 채택(치명)** docSource.ts:71 · store.ts:277 — 막힘 해제(unblock — 메모리 · 다른 탭 공유 표식 둘 다)는 **이 화면이 서버에서 새로 받은 응답**(캐시 · placeholder · 이전 판정이 아님)으로 같은 영역 · 같은 버전이 `edit`임을 확인했을 때만 한다. 캐시된 오래된 `edit` 목록으로 들어온 탭은 해제하지 않는다. 해제 판정을 한 곳(함수 하나)으로 모아 이유를 주석으로 남긴다.
- 시험(RED→GREEN): ① 탭 A가 거부를 받아 공유 표식 · 탭 B는 이전 `edit` 목록 캐시를 가진 채 모델 화면 다시 진입 → 서버 응답 전 get · list가 사본을 주지 않음 · 표식 그대로 ② 그 뒤 서버 응답이 `review`면 계속 막힘 ③ 서버 응답이 `edit`(반려 · 회수)면 그때 해제되어 사본이 다시 읽힘.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
- 수정 3 뒤 조정자 원인 점검 — 보고에 ‘막힘 · 해제가 일어나는 모든 지점 표(지점 · 조건 · 근거 응답)’를 적는다.
## 검사(수정 회차)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-confirm-hidden.test.ts apps/web/test/model-recover-page.test.ts apps/web/test/model-confirm-docsource.test.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로. 커밋 메시지에 ‘수정 3 · opus high · TP2604f-R2-01’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN · 막힘/해제 지점 표 → worker_done.
