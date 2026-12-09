역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/qa.md, 작업 지시서 docs/impl/specs/T-P2-G6B11.md, 장부 D:/project/DBModeler/docs/impl/g6b-ledger.md(G6B11 행 + 결정 행 219 · 228 · 235 ~ 238 부근 + ‘결정(2026-12-09, G6F05 수정 1 보고)’ 줄), 결정 D:/project/DBModeler/docs/impl/decisions/D-072-p2-g6-approvals-contract-gaps.md, 목업 docs/ux/mockups/approvals.html 922 · 950 ~ 956(목업 = 사양).
작업: T-P2-G6B11 수정 2 — 같은 worktree · 브랜치(Jake0415/t-p2-g6b11, 마지막 2448197)에서 이어서. **도구 작업이라 이번이 마지막 회차**(속도 규칙 2).
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 이미 있는 worktree · 브랜치에서 이어서 한다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
## 먼저
- `git merge --no-edit main`으로 main을 받는다(결재함 화면 수정 G6F05 · 결재 계약 G6F15가 들어와 있다). 충돌이 나면 멈추고 조정자에게 묻는다.
## 조정자 판정 — 시험만 고친다(화면 · API는 고치지 않는다)
- **119**(e2e/behaviors/approvals-g6b11-b.spec.ts 505줄 부근): 목업 950 ~ 956은 대기함에서 처리한 최종 승인 알림에 [이 확정본으로 DDL]만 남긴다. **[확정본 보기] 기대를 뺀다**(알림 글 · 확정본 버전 · [이 확정본으로 DDL] 단언은 그대로).
- **123 · 127**(approvals-g6b11.spec.ts 522줄 · 491줄 부근): 결재자와 신청자가 다른 브라우저(다른 계정)인 준비에서는 결재자 화면이 신청자 바구니를 쓰지 않는다(D-072). 알림의 ‘신청자 바구니로 n건 돌려보냄’ · 바구니 내용 단언을 **결재자 화면에서 빼고**, 결재자 쪽은 상태 · 이력(‘반려’ · ‘항목 n건 반려’ + 사유) · 사전 항목 ‘진행 중’ 해제를 단언한다. 신청자 쪽 복원(사전 화면에서 반려 항목이 바구니로 돌아옴)은 G6F03 연결 회차 뒤에 붙일 단언이라 이번에는 **시험 안에 한 줄 주석으로 자리만 남긴다**(skip · fixme 아님 — 단언을 쓰지 않는다). 127의 ‘진행 중 해제 수’ 단언은 알림이 사라지기 전에 먼저 확인하게 순서를 잡는다.
- **082**(approvals-g6b11.spec.ts 318줄 부근): 같은 파일의 다른 시험이 만든 자료가 섞이는지 먼저 한 번 돌려 확인한다(D-072 18줄). 자료 섞임이면 이 시험이 만든 문서만 열어 단언하게 고친다. 화면 결함이면 고치지 말고 행 · 근거를 보고한다.
- main을 받은 뒤 **수정 1 보고에서 실패하던 34건(approvals-g6b11 23 · -b 11)을 다시 판정**한다. G6F05가 고친 행(077 · 079 · 080 · 083 · 094 · 095 · 102 · 103 · 112 · 113 · 116 · 129 · 159 등)은 통과해야 한다 — 아직 실패면 시험 준비 문제인지 화면 문제인지 가르고, 시험 준비 문제만 고친다.
- 계약 → BE → 화면 연결 회차 몫으로 정한 행(081 · 086 · 087 · 088 · 090 · 107 · 108 · 114 · 115 · 118 · 158 · 163 · 165 — G6F16 · G6F05 연결 회차)과 P3로 미룬 행(131 · 132 · 166)은 **실패하는 것이 맞다**. 기대를 바꾸지 않고 그대로 둔다.
- 그 밖의 시험은 건드리지 않는다. 기대를 약하게 만들지 않는다(단언 삭제 · skip · fixme · `.first()`로 넘기기 금지 — 위에 적은 119 · 123 · 127의 뺄 단언만 뺀다).
## 검사(G1)
- `npm run typecheck` · `npm run lint`
- 여유 메모리 7GB 이상일 때만, 파일 하나씩: `node scripts/e2e-db-reset.mjs` 뒤 `npx playwright test e2e/behaviors/approvals-g6b11.spec.ts --workers=1` 1회, 이어서 `npx playwright test e2e/behaviors/approvals-g6b11-b.spec.ts --workers=1` 1회 — 파일마다 통과 · 실패 · 건너뜀 수. 멈추면 다시 돌리지 않고 보고한다.
- 불안정 확인: 고친 시험만 `--repeat-each=3`.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
쓰기 범위: e2e/behaviors/approvals-g6b11.spec.ts · approvals-g6b11-b.spec.ts 만. 제품 코드 · 목업 · 다른 시험 파일 금지. E2E에서 DB 직접 쓰기 금지(API · 화면으로 준비).
보고 → `worker_done`: 고친 줄 · 082의 원인(자료 섞임 / 화면) · 명령별 통과/실패/건너뜀 수 · **남은 실패 행마다 원인 한 줄(연결 회차 몫 / P3 / 화면 결함 / 그 밖)** · 커밋 해시.
