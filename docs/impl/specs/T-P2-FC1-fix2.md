역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 수정 1 지시서 docs/impl/specs/T-P2-FC1-fix1.md, 재리뷰 원문 docs/impl/reviews/T-P2-FC1-rereview1.md(main에 있음 — 이 worktree에 없으면 `git show main:docs/impl/reviews/T-P2-FC1-rereview1.md`)
작업: T-P2-FC1 수정 2 — 같은 worktree · 브랜치(Jake0415/t-p2-fc1, 마지막 2845f67)에서 이어서. 재리뷰 1에서 수정 1이 만든 회귀 높음 2건(모두 ImportUndo.tsx)을 고친다. 02 · 03은 고쳐짐 — 손대지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정 — 2건 채택(이번 수정의 회귀)
- **R1-01** `ImportUndo.tsx:212` — ‘함께 지우기’를 체크하고 다시 세기가 끝나면 체크 칸이 잠겨 되돌릴 수 없다. 서버 `edited.removed`는 이번 계획(alsoRemove)에 든 항목에도 true인데 화면이 그 값으로 칸을 잠근다. 잠금은 **사용자가 고를 수 없는 항목(기본 지움 등)** 에만 — 사용자가 고른 항목(alsoRemove에 든 것)은 체크 해제 가능. 시험 응답을 실제 서버 형태(고른 항목 removed: true)로 바꿔 체크 → 해제 → 다시 세기를 단언.
- **R1-02** `ImportUndo.tsx:124 · 148` — 선택을 바꾼 뒤 다시 세기(dryRun)가 실패하면 새 체크 상태가 남은 채 실행 단추가 다시 켜지고, 누르면 이전 계획의 seq · alsoRemove가 간다. **현재 선택에 대한 다시 세기가 성공할 때까지 실행을 막는다**(실패면 흐리게 + 이유 · [다시 세기] 또는 선택을 마지막 성공 계획으로 되돌림 — 목업 · 26 §8-1에 맞는 쪽, 고른 쪽을 보고). press는 현재 선택과 계획의 alsoRemove가 같은지 확인. 시험: dryRun 실패 → 실행 안 보냄.
- 고친 곳 밖으로 넓히지 않는다. RED → GREEN.
## 검사(수정 회차 — 고친 범위만)
- `npm run typecheck` · `npx tsc -p apps/web/tsconfig.json --noEmit` · `npm run lint`
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-recover-page.test.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트 · sed로 파일 쓰기 금지).
- 커밋 메시지에 ‘수정 2 · opus medium · TPFC1-R1-01 · R1-02’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
