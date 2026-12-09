역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/qa.md, 작업 지시서 docs/impl/specs/T-P2-G6B10.md, 장부 D:/project/DBModeler/docs/impl/g6b-ledger.md(G6B10 행 + ‘G6B10 · G6B11’ 결정 행 235 ~ 238 부근), 결정 D:/project/DBModeler/docs/impl/decisions/D-072-p2-g6-approvals-contract-gaps.md, 목업 docs/ux/mockups/approvals.html(목업 = 사양).
작업: T-P2-G6B10 수정 2 — 같은 worktree · 브랜치(Jake0415/t-p2-g6b10, 마지막 9606c00)에서 이어서. **도구 작업이라 이번이 마지막 회차**(속도 규칙 2).
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 이미 있는 worktree · 브랜치에서 이어서 한다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
## 먼저
- `git merge --no-edit main`으로 main을 받는다(결재함 화면 수정 G6F05 · 결재 계약 G6F15가 들어와 있다). 충돌이 나면 멈추고 조정자에게 묻는다.
## 조정자 판정 — 시험만 고친다(화면 · API는 고치지 않는다)
- **017 ~ 020**(e2e/behaviors/approvals-g6b10.spec.ts 328줄 · 1311줄 부근 — 문서 유형 · 단계 필터): 같은 파일의 다른 시험이 만든 문서가 목록에 섞여 건수 · 행 단언이 흔들린다(D-072 18줄). 먼저 한 번 돌려 실패 원인이 **자료 섞임인지 화면 결함인지** 가른다. 자료 섞임이면 이 시험이 만든 문서만 세게 고친다(이 시험의 접두 이름 · 만든 문서 id로 행을 좁힘, 또는 시험 전용 시스템 · 영역). 건수 단언을 ‘n 이상’으로 느슨하게 만들지 않는다. 화면 결함이면 고치지 말고 행 · 근거(화면 값 · 기대 값)를 보고한다.
- main을 받은 뒤 **수정 1 보고에서 실패하던 13건을 다시 판정**한다. G6F05가 고친 행(011 · 043 · 056 · 066 · 071 · 076 등)은 통과해야 한다 — 아직 실패면 시험 준비 문제인지 화면 문제인지 가르고, 시험 준비 문제만 고친다.
- 계약 → BE → 화면 연결 회차 몫으로 정한 행(023 · 027 · 046 · 047 · 053 · 058 · 057 — G6F16 · G6F05 연결 회차)은 **실패하는 것이 맞다**. 기대를 바꾸지 않고 그대로 둔다.
- 그 밖의 시험은 건드리지 않는다. 기대를 약하게 만들지 않는다(단언 삭제 · skip · fixme · `.first()`로 넘기기 금지).
## 검사(G1)
- `npm run typecheck` · `npm run lint`
- 여유 메모리 7GB 이상일 때만: `node scripts/e2e-db-reset.mjs` 뒤 `npx playwright test e2e/behaviors/approvals-g6b10.spec.ts --workers=1` 1회 — 통과 · 실패 · 건너뜀 수. 멈추면 다시 돌리지 않고 보고한다.
- 불안정 확인: 고친 시험만 `--repeat-each=3`.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
쓰기 범위: e2e/behaviors/approvals-g6b10.spec.ts 만. 제품 코드 · 목업 · 다른 시험 파일 금지. E2E에서 DB 직접 쓰기 금지(API · 화면으로 준비).
보고 → `worker_done`: 고친 줄 · 017 ~ 020의 원인(자료 섞임 / 화면) · 명령별 통과/실패/건너뜀 수 · **남은 실패 행마다 원인 한 줄(연결 회차 몫 / 화면 결함 / 그 밖)** · 커밋 해시.
