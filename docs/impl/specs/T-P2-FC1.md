역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, .claude/skills/tdd-workflow/SKILL.md, 계약 작업 지시서 docs/impl/specs/T-P2-CB1.md(어떤 칸이 생겼는지), followups F-590 · F-601 · F-608 · F-610 · F-635 · F-636 행(docs/impl/followups.md), 목업 `docs/ux/mockups/standardize.html` + `model.html`(가져오기 이력 · 취소) + `assets/app.js`
작업: T-P2-FC1 CB1 계약 칸을 화면에 연결 — 표준 맞추기 [실행 취소] · 가져오기 취소 현재 버전 판정 · 신청 중 용어 문서 · 미등록 단어 · 가져오기 경고 수
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: 새 `t-p2-fc1`(main 기준 — CB1 병합 포함). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts`. db:up 금지 · npm install 금지. **F-397**: worktree typecheck가 @neodb/*를 main dist로 풀 수 있다 — 시작할 때 `npm run build -w packages/api-client`(또는 지금 main dist에 CB1 칸이 있는지 확인)로 새 칸 타입이 보이는지 먼저 확인하고, 안 보이면 보고에 적는다.

## 할 일(항목마다 목업 근거 확인 → RED → GREEN)
1. **F-608** 표준 맞추기 적용 성공 토스트 [실행 취소]: `StdAlignResult.checkpointId`(null이면 단추 없음)로 그 시점 되돌리기(406r 복원 경로 재사용)에 연결. 지금 ‘적용 창 유지’ 임시 처리를 걷어 낸다(apps/web/src/pages/standardize/flow.ts 등).
2. **F-590** 가져오기 취소(BH-model-517 · 518): 이력 행의 `ver` · `undoableHere`로 현재 버전에서 취소 가능 여부를 판정해 숨김 · 흐리게 + 이유를 목업대로. `undoableInVersion` 임시 판정을 대체. 주로 `apps/web/src/pages/model/imports/ImportUndo.tsx`. **`ModelPage.tsx`는 T-P2-407g가 고치는 중** — 이 파일은 `undoableInVersion` 관련 줄만 최소로 바꾸고, 더 필요하면 고치지 말고 보고.
3. **F-601 · F-610** 신청 중 용어로 맞춤(wait_term): 행의 `doc`(진행 중 신청 문서 id)를 써서 결재함 목록 + 상세를 차례로 읽던 찾기를 걷어 낸다. `doc`이 없으면(볼 수 없음) 목업의 볼 수 없음 처리. reqDoc이 있는 속성의 wait_term이 허용으로 오는지 화면에서 확인.
4. **F-636** W-UNREG 행: `cand`(미등록 단어)가 있으면 이름 전체 대신 미등록 단어만 강조(목업 standardize 해당 줄).
5. **F-635** 가져오기 목록 ‘경고 n’ 칸(standardize.html 121줄): 계약의 warnings 수로 표시.
- 고친 곳 밖으로 넓히지 않는다. 목업과 다르다고 판단되면 고치지 말고 근거와 함께 보고.
권한 영향: 권한표 변경 없음. [실행 취소] · 가져오기 취소는 기존 model.edit 판정 그대로(권한 없으면 숨김 · 흐리게 + 이유 — 지금 동작 유지). 신청 문서는 열람 판정에 따라 doc이 없을 수 있음(CB1 R1-01).

검사(G1 — 속도 규칙 6, 명령마다 통과 · 실패 · 건너뜀 수):
- `npm run typecheck` · `npx tsc -p apps/web/tsconfig.json --noEmit` · `npm run lint`
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/standardize apps/web/test/model-recover-page.test.ts` + 가져오기 이력 · 취소 시험 파일 + 새 시험
- E2E: `npx playwright test e2e/behaviors/standardize.spec.ts`(맡은 파일만)
- 바꾼 파일 줄 커버리지 80% · RED→GREEN 증거. trace:test · test:record 하지 않음. 시도는 3번 · 30분 안에서.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트로 파일 쓰기 금지).
금지: apps/web 밖 · 목업 · e2e/* 수정 · 잠금 파일 · npm install · PERMS. ModelPage.tsx는 위 2번 제한.
보고(_common.md §3) → `worker_done`: 바꾼 파일 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · F마다 닫음 / 남김(근거) · RED→GREEN 증거 · 스스로 정한 것.
