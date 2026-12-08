역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 작업 지시서 docs/impl/specs/T-P2-FB1.md, 리뷰 원문 docs/impl/reviews/T-P2-FB1-review.md
작업: T-P2-FB1 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-fb1, 마지막 03be7ec)에서 이어서. 리뷰(sol medium, 8841611...03be7ec)의 높음 1건만 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정
- **TPFB1-01 높음(채택)** `apps/web/src/pages/standardize/StandardizePage.tsx:186` — 진행 띠 필터 링크를 누른 뒤 뒤로 · 앞으로 가면 URL만 돌아오고 칩은 이전 필터에 머문다. 같은 영역에서 URL(`f` 등)이 바뀔 때마다 칩과 모델 맥락 행을 다시 맞춘다(목업 standardize.html 492 ~ 502 — 맥락 행이 필터에 가려지면 전체 목록). 시험: 띠 링크 클릭 → 뒤로 → 앞으로 각각 칩 · 행 단언.
- 중간 02 · 03 · 04는 followups(F-652 · F-653 · F-654)로 보냈다 — 손대지 않는다. 고친 곳 밖으로 넓히지 않는다. RED → GREEN.
## 검사(수정 회차 — 고친 범위만)
- `npm run typecheck` · `npx tsc -p apps/web/tsconfig.json --noEmit` · `npm run lint`
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/standardize`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트로 파일 쓰기 금지).
- 커밋 메시지에 ‘수정 1 · opus medium · TPFB1-01’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
