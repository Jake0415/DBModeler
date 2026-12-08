역할: collab
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/collab.md, 지시서 docs/impl/specs/T-P2-406kc.md · T-P2-406kc-fix2.md · T-P2-403b.md(55줄 기한 규칙 §4), 리뷰 docs/impl/reviews/T-P2-406kc-rereview1.md · T-P2-406kc-rereview2.md(모두 main 체크아웃 D:/project/DBModeler 경로에서 읽음)
작업: T-P2-406kc 수정 3 — worktree t-p2-406kc(마지막 7147ddc)에서 이어서. 재리뷰 2의 높음 1건(TP2406kc-R1-02 남음)만 고친다. **새 작업자**(앞 회차 맥락 없음).
모델 · effort: claude-opus-5-5 · **high** (수정 3)
## 조정자 원인 점검(수정 3 규칙)
- 사양 · 계약 · 크기 · 환경 · 의견 충돌이 아니다. 05 · R1-01은 재리뷰 2에서 고침 확인됐고, 남은 것은 R1-02 하나 — 수정 2가 ‘시작 전 기한 · 종료 신호 확인 + SET LOCAL 한 번’까지만 해서 **재응답 조회 도중 · 끝난 뒤**가 비었다. 범위가 좁으니 그대로 고친다.
## 할 일
- apps/collab/src/batch/run.ts 70줄 `replayWithin`: 재응답 조회(`h.replay`) 전체가 묶음 기한 안에 끝나거나 503(BatchError unavailable)이어야 한다(403b §4).
  - 문장 합계가 기한을 넘지 않게: 문장마다 남은 시간으로 statement_timeout을 다시 걸거나, 조회 전체를 기한 타이머 · 종료 신호와 경합시켜 넘으면 트랜잭션을 되돌리고 503 — 방법은 정해도 된다(고른 이유 보고). 연결이 늦게 끝나는 조회에 묶여 남지 않게 한다.
  - `h.replay`가 끝난 뒤 결과를 돌려주기 **전에** 기한 · 종료 신호를 다시 확인한다 — 넘었거나 취소면 503(늦은 200 금지).
  - 같은 길을 쓰는 import_excel · restore 재응답도 그대로 따라간다(batch.import 통합 회귀).
- 시험(RED 먼저): ① 조회 도중 기한 만료(가짜 replay가 기한을 넘겨 끝남) → 503 · 200 안 나감, ② 조회 도중 종료 신호 → 503, ③ 여러 문장 각각은 짧지만 합계가 기한 초과 → 503. 기존 시작 전 만료 · 취소 시험은 유지.
- 고친 곳 밖으로 넓히지 않는다. 지적이 사양과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
## 검사(수정 회차)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/collab`
- 통합: `npx vitest run -c vitest.integration.config.ts apps/collab/test/integration/checkpoint.restore.test.ts apps/collab/test/integration/batch.import.test.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 확인 · 수정은 Read/Grep/Write/Edit 도구로(이어 붙인 node -e · heredoc 명령은 거부됨).
- 커밋 메시지에 ‘수정 3 · opus high · TP2406kc-R1-02’.
보고: 고침 / 안 고침(근거) · 고른 방법과 이유 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
