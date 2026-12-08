역할: be
> **도구 · 운영 작업 — 속도 규칙 2(수정 2회까지)** · 시험 층 규칙 6 우선(trace:test · test:record 하지 않음).
먼저 읽기: docs/impl/roles/_common.md, followups F-647 · F-550 행(docs/impl/followups.md), docs/arch/02-dev-setup.md(worktree 환경)
작업: T-P2-TL1 시험 환경 묶음 — ① worktree 포트 배정이 Fetch 금지 포트를 피하게(F-647) ② collab 통합 시험 TP2403R3-01 고정 대기 → 조건 기다림(F-550)
난이도: L1
모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: 새 `t-p2-tl1`(main 기준). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts`. db:up 금지 · npm install 금지.
**조정자 결정**: 도구 묶음이라 이 작업에 한해 아래 쓰기 허용 경로(scripts · apps/collab 시험 파일 하나)를 BE 역할에 연다.

## 할 일
1. **F-647** `scripts/worktree-env.ps1`(88줄 `$CollabPortOffset = 2000` · 408줄 `.env` 쓰기): COLLAB_PORT(API_PORT+2000) · COLLAB_RPC_PORT(API_PORT+3000) · WEB_PORT가 Fetch 표준 금지 포트(https://fetch.spec.whatwg.org/#port-blocking 목록 — 1 · 7 · 9 · … · 6000 · 6566 · 6665 ~ 6669 · 6697 · 10080 등, 목록을 스크립트에 상수로)에 걸리면 그 API_PORT 후보를 건너뛰고 다음 후보를 고른다(오프셋 규칙은 유지 — `scripts/playwright-reporters.mjs` COLLAB_PORT_OFFSET · `playwright.config.ts` applyCollabEnv가 같은 오프셋을 가정). 이미 금지 포트로 배정된 worktree는 다음 실행 때 다시 배정되게 한다(기존 .env 값이 금지 포트면 새로 고름).
   - playwright.config.ts · playwright-reporters.mjs가 오프셋 말고 포트를 따로 계산하는 곳이 있으면 같은 금지 목록을 쓰게 맞춘다(바꾸지 않아도 되면 그 근거를 보고).
   - 시험: 포트 고르기 함수를 떼어 Pester 없이 확인할 수 있게(예: `-WhatIf` 비슷한 `-PrintPorts` 스위치 또는 node 보조 스크립트 + vitest `scripts/test/*.test.ts`) — 4665 → 건너뜀, 4423 → 그대로.
2. **F-550** `apps/collab/test/integration/collab.server.test.ts` [TP2403R3-01](540줄대 `await new Promise((r) => setTimeout(r, 300))` — ‘첫 판정은 끝나고 적재(잠금)에서 기다리는 중’ 가정): 고정 300ms 대신 그 상태를 직접 기다린다(첫 verify 완료 표지 · 적재가 잠금에서 대기 중임을 알 수 있는 조건 — 시험 도우미 holdVerify 상태나 pg_locks 대기 조회). 제품 코드는 바꾸지 않는다(시험만). 기계 부하에서도 통과하게.
   - 확인: 그 시험을 **5번 연달아** 단독 실행 + 다른 작업 부하가 있는 상태 그대로 — 결과를 보고.
## 검사(G1)
- `npm run typecheck` · `npm run lint`
- 포트 고르기 시험(만든 것) · `npx vitest run -c vitest.integration.config.ts apps/collab/test/integration/collab.server.test.ts`(파일 전체 1회 + -t TP2403R3-01 5회)
- `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1`를 이 worktree에서 다시 실행해 .env 포트가 금지 목록 밖인지(값을 보고 — 비밀 값은 출력하지 않음).
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트로 파일 쓰기 금지).
쓰기 허용: `scripts/worktree-env.ps1` · `scripts/playwright-reporters.mjs`(필요할 때만) · `scripts/test/` 새 시험 · `apps/collab/test/integration/collab.server.test.ts`.
금지: apps/*/src · packages/* · playwright.config.ts(필요하면 ask) · e2e/* · 목업 · 잠금 파일 · npm install · 다른 worktree .env · main 개발 DB.
보고(_common.md §3) → `worker_done`: 바꾼 파일 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · 금지 포트 목록 출처 · 5회 결과 · 스스로 정한 것.
