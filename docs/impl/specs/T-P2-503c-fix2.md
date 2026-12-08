역할: collab
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/collab.md, 지시서 docs/impl/specs/T-P2-503c-fix1.md, 재리뷰 원문 docs/impl/reviews/T-P2-503c-rereview1.md, 결정 docs/impl/decisions/D-062-p2-503c-judge-gens-share-migration.md
작업: T-P2-503c 수정 2 — 같은 worktree · 브랜치(Jake0415/t-p2-503c, 마지막 c45aa37)에서 이어서. 재리뷰 1(sol medium)의 높음 1건.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정
- 02 · 03 · 04 고침 확인. 01 구현(0016 · FOR SHARE · 권한)은 확인됐고 **장벽 시험만** 막는 실패다.
- **TP2503c-R1-01**(batch.bulk.test.ts:248): 지금 시험은 잠금 대기를 관측하지 못해도 3초 뒤 bump를 커밋하고, 409 stale은 잠금 없이도 나올 수 있어 ‘확인 → 커밋까지 잠금 유지’를 증명하지 못한다. 고칠 것:
  1. bulk가 **최종 세대 확인을 마친 뒤 커밋 직전**에 멈추게 한다 — 시험 전용 걸쇠(예: 처리기에 주입하는 `beforeCommit` 훅, 제품 기본값은 아무것도 안 함. 환경 변수로 켜는 제품 분기는 만들지 않는다).
  2. 그 상태에서 다른 연결이 `judge_bump()`를 시작하고, **관측 권한이 있는 연결**(DB 초기 관리 계정 · pg_monitor 등 — 시험 설정에 이미 있는 것을 쓰고, 없으면 그 연결 하나만 시험에서 만든다)에서 `pg_blocking_pids(<bump pid>)`에 bulk 저장 트랜잭션의 pid가 들어 있음을 **단언**한다(시간 대기로 대신하지 않음 — 조건을 폴링하고 시간 초과면 실패).
  3. bulk를 커밋시킨 뒤 bump가 끝나고 세대가 올라감을 단언한다. bulk 결과는 확인한 옛 세대로 저장됨(정상)과 다음 요청이 새 세대를 봄을 단언한다.
  4. 반대 순서(bump가 먼저 FOR UPDATE를 잡은 채 → bulk가 확인 단계에서 기다림 → bump 커밋 → bulk stale)도 같은 방식으로 pg_blocking_pids를 단언한다.
- 걸쇠를 빼면 시험이 실패하는지(RED) 보고한다 — 예: FOR SHARE를 잠시 일반 SELECT로 바꿔 돌렸을 때 2의 단언이 실패.
- 고친 곳 밖으로 넓히지 않는다. F-613(05)은 손대지 않는다.
## 검사
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/collab`
- `npx vitest run -c vitest.integration.config.ts apps/collab/test/integration/batch.bulk.test.ts`(3번 연속 통과 — 불안정 없음 확인)
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로. 커밋 메시지에 ‘수정 2 · opus medium · TP2503c-R1-01’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거(잠금 빼고 실패) → worker_done.
