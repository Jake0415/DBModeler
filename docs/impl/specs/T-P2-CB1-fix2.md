역할: contract
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 작업 지시서 docs/impl/specs/T-P2-CB1.md, 수정 1 지시서 docs/impl/specs/T-P2-CB1-fix1.md, 재리뷰 원문 docs/impl/reviews/T-P2-CB1-rereview1.md
작업: T-P2-CB1 수정 2 — 같은 worktree · 브랜치(Jake0415/t-p2-cb1, 마지막 18031c2)에서 이어서. 재리뷰 1의 치명 1건만 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정
- **R1-01 치명(채택)** `apps/api/src/std-align/context.ts:139` — 인증 뒤 현재 사용자 행이 없으면(삭제 · 비활성) `openTermDocs`가 요청 시작 시점의 actor로 판정해 신청 문서 ID를 돌려줄 수 있다. 결재 상세(`approvals.service.ts:375`)와 같게 **현재 사용자 행이 없으면 `doc`을 생략**한다(열람 판정 함수를 공유할 수 있으면 공유). 회귀 시험: 사용자 행을 지운 뒤 같은 요청 → `doc` 없음.
- 이전 지적 01 ~ 04는 고쳐짐 — 손대지 않는다. 고친 곳 밖으로 넓히지 않는다. RED → GREEN.
## 검사(수정 회차 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `npm run api:check`
- 고친 파일의 vitest + 그 통합 시험 파일만(`npm run test:integration -- <파일>`)
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트로 파일 쓰기 금지).
- 커밋 메시지에 ‘수정 2 · opus medium · TPCB1-R1-01’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
