역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
작업: T-P2-406r G4 맞춤 — 조정자가 main에 406kc · 606 · 602s · 503b 맞춤 · 406r을 병합한 뒤(로컬 main 989949a, push 전) `npm run build`(apps/web `tsc -p tsconfig.json`)가 실패한다. worktree t-p2-406r(브랜치 Jake0415/t-p2-406r)에서 **먼저 `git merge main`**(빨리 감기) 뒤 고친다.
모델 · effort: claude-opus-5-5 · medium
## 깨진 것
- `apps/web/src/pages/model/collab/session.ts(656,35): error TS2322: Type '"bulk" | "import_excel" | "restore" | "checkpoint_restore"' is not assignable to type '"bulk" | "import_excel" | "restore"'` — 406kc가 model-doc 묶음 종류(BATCH_KINDS)에 `checkpoint_restore`를 더했다. 웹 이벤트 형(`{t:'batch', kind}`)과 그 알림을 받는 곳(동료 편집 알림 · 토스트 문구 · 작업본 기록 새로고침)을 `checkpoint_restore`까지 받도록 고친다. 형은 손으로 다시 적지 말고 model-doc 형(BatchKind 등)에서 가져온다.
- 문구는 목업 그대로(되돌리기 알림 — model.html · app.js에서 작업본 기록 되돌리기 동료 알림 문구를 찾아 그대로). 목업에 없으면 restore와 같은 문구를 쓰고 보고에 적는다.
## 검사
- `npx tsc -p apps/web --noEmit` 종료 0 · `npm run build -w apps/web`(또는 `npm run build`) 종료 0 · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-recover-units.test.ts apps/web/test/model-recover-page.test.ts` + 알림 처리를 바꾼 곳의 시험(종류별 알림 1건 RED → GREEN)
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘G4 맞춤 · opus medium · 406kc checkpoint_restore 종류’.
보고: 고친 것 · 문구 근거 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 → worker_done.
