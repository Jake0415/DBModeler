역할: collab
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/collab.md, 작업 지시서 docs/impl/specs/T-P2-406s.md, 리뷰 원문 docs/impl/reviews/T-P2-406s-review.md
작업: T-P2-406s 수정 1 — 같은 worktree · 브랜치(t-p2-406s, 마지막 9a4c013)에서 이어서. 리뷰(sol medium)의 높음 1건을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정
- **01 채택(막는 실패)** doc-ctl.ts:527 — 첫 SyncStep2 응답이 그 연결의 송신 큐에 들어가기 전에는 그 연결에 `seq` 알림을 보내지 않는다(방송 · 서버 묶음 경로 모두). 첫 동기화 직후 알림(이미 있는 경로)이 그 연결의 첫 seq가 된다. 새 연결의 첫 응답을 잡아 둔 사이 동료 저장이 끝나는 통합 시험으로 ‘알림 순서 + 받은 시점 문서 내용 ⊇ seq까지 저장분’을 함께 단언한다.
- **02(중간)** 는 F-629로 보냈지만, 01 시험을 쓰면서 같은 도우미를 쓰면 함께 고친다: 알림마다 받은 시점 상태를 따로 기록해 각각 검증 · 늦게 접속한 C의 첫 알림에도 holdsUpTo 적용.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/collab/test/seq-406s.test.ts packages/model-doc/test/seq-406s.test.ts`
- collab 통합: checkpoint.restore.test.ts와 새로 쓴 통합 시험 파일만
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 1 · opus medium · TP2406s-01(· 02)’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
