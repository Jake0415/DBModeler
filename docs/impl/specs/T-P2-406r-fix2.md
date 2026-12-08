역할: fe
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/specs/T-P2-406r-fix1.md(원칙 그대로), 재리뷰 원문 docs/impl/reviews/T-P2-406r-rereview1.md(main 체크아웃 D:/project/DBModeler 경로에서 읽음)
작업: T-P2-406r 수정 2 — worktree t-p2-406r(마지막 5457acd)에서 이어서. 재리뷰 1의 막는 실패 4건(치명 R1-01 · R1-02, 높음 R1-03 · R1-04 — 이전 02 · 04 · 05 · 06 · 07의 남은 빈틈)을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정 — 4건 채택
- **R1-01(02 · 05)** 사본이 최신인지는 Yjs 상태 벡터만이 아니라 **삭제를 포함한 문서 변경**으로 판정한다(예: Y.Doc `update` 이벤트마다 올리는 변경 순번 · 또는 삭제 집합까지 담은 encodeStateAsUpdate 비교 — 방법은 정해도 됨). 지운 항목 되살리기(del 표식 제거)처럼 상태 벡터가 그대로인 변경도 다시 쓴다. 이미 kept인 상태에서 새 편집이 오면 **그 쓰기가 끝날 때까지 kept를 푼다**. 속성 입력만 대기 중인 경우도 이동 가로채기 조건에 넣는다(leave.tsx 61줄 근처). 시험: 쓰는 중 되살리기 → 사본에 들어감 · kept 상태 + 새 편집 → 쓰기 끝나기 전 kept 아님 · 입력 대기만 있을 때 이동 가로챔.
- **R1-02(04)** 비교 행 0이라는 이유로 자동 삭제할 때는 **사본의 버전 = 지금 서버본 버전**일 때만. 다르면 보존(locked와 같은 처리). 시험: v4 사본 변경값이 v3 서버본과 같아도 v3 탭이 지우지 않음.
- **R1-03(06)** 재대조로 창을 다시 그릴 때 **사용자의 기존 선택을 유지**하고, 대조 중 바뀐 행만 해제한다. 안내 문구의 n과 실제 해제 수가 같아야 한다. 시험: 사용자가 해제한 행이 재대조 뒤에도 해제 상태.
- **R1-04(07)** 적용 직전 대조에 **삭제 영향에 포함된 관계 id 집합**도 넣는다. 달라졌으면 그 엔터티 선택을 풀고 안내. 시험: 충돌 표시가 이미 붙은 엔터티를 고른 뒤 동료가 관계 추가 → 선택 풀림 · 안내.
- 중간 R1-05(kv.fail이 쓰기 · 삭제를 함께 실패시킴)는 F-591. 같은 시험을 고치는 김에 쓰기만 실패 + 삭제 호출 없음 단언으로 고쳐도 된다.
- 01 화면 시험에서 뺀 토스트 단언의 이유를 커밋 메시지 또는 시험 주석에 적는다(재리뷰가 근거를 찾지 못함).
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
- 603w가 main에 병합됐다(7343a1f). 시작할 때 `git merge main`으로 받고 충돌이 있으면 해결한다(ModelPage.tsx 겹침 가능).
## 검사(수정 회차)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-recover-units.test.ts apps/web/test/model-recover-page.test.ts apps/web/test/model-collab-page.test.ts apps/web/test/model-collab-units.test.ts apps/web/test/model-page.test.ts apps/web/test/model-confirm-wire.test.ts`(있는 파일만)
- 커밋 메시지에 ‘수정 2 · opus medium · TP2406r-R1-01 ~ 04’.
- 명령은 한 줄짜리 단순 명령만 쓰고, 파일 확인 · 수정은 Read/Grep/Write/Edit 도구로 한다(이어 붙인 node -e · heredoc 명령은 거부됨).
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
