역할: collab
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/collab.md, 작업 지시서 docs/impl/specs/T-P2-503c.md, 리뷰 원문 docs/impl/reviews/T-P2-503c-review.md
작업: T-P2-503c 수정 1 — worktree t-p2-503c(브랜치 Jake0415/t-p2-503c, 마지막 d5e28cf)에서 이어서. 리뷰(sol medium, 범위 843104c...26c0e20)의 높음 4건(TP2503c-01 ~ 04)을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 높음 4건 채택(막는 실패)
- **01 세대 확인 잠금**(bulk.ts 155): 최종 세대 확인을 세대 갱신과 **같은 잠금 규약**으로(예: `judge_gens` 행 `FOR SHARE`/`FOR UPDATE` — 0013 157줄 judge_bump가 잡는 잠금과 충돌하게). 확인과 커밋 사이에 세대 갱신이 끼어드는 통합 시험(두 연결 · 장벽)으로 고정한다.
- **02 멱등 재응답 경합**(run.ts 137): 같은 키 두 번째 요청이 사전 조회에서 못 찾은 뒤 첫 묶음이 커밋되고 세대가 오르면 stale로 끝나는 문제. **stale로 끝내기 전에 같은 requestKey의 커밋 결과를 다시 확인**하거나, 최종 트랜잭션에서 잠금 아래 재응답 · 세대를 함께 판정한다. 두 요청이 겹치는 통합 시험에서 두 응답(같은 applied · review, 하나는 replayed) · DB 행 수를 단언한다.
- **03 속성 찾기 일관성**(bulk.ts 128): 비교와 쓰기가 **같은 대상**((entityId, itemId))을 쓴다 — 비교용 스냅샷 · 모델에서도 보낸 entityId 아래 속성을 찾는다. 서로 다른 엔터티에 같은 속성 id가 있고 하나만 바뀌는 시험(D-057 결정 04).
- **04 비대상 사유**(bulk.ts 65): 상태 전환으로 사유가 저장되는 칸이 바뀌면(exReason → naReason 등) 문자열이 같아도 사유를 새 칸에 쓴다. rules `alignChanges`(packages/rules)는 고치지 말고 bulk.ts 쓰기에서 처리한다 — rules를 고쳐야만 되면 `orca orchestration ask`. 최종 스냅샷의 `naReason`을 단언하는 시험.
- 중간 05(적용 0건 시험의 갱신 행 · 감사 after.review 단언)는 followups F-613으로 보냈다 — 01 ~ 04 시험을 쓰며 같은 파일을 손대면 함께 단언해도 된다(선택).
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/collab packages/model-doc`
- `npx vitest run -c vitest.integration.config.ts apps/collab/test/integration/batch.bulk.test.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 1 · opus medium · TP2503c-01 ~ 04’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
