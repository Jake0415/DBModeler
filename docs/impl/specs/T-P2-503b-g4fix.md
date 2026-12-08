역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
작업: T-P2-503b G4 맞춤 — 조정자가 main에 406kc · 606 · 602s를 병합한 뒤(로컬 main c0dc23b, 아직 push 전) G4에서 503b 코드 · 시험이 깨졌다. worktree t-p2-503b(브랜치 Jake0415/t-p2-503b)에서 **먼저 `git merge main`**(로컬 main — 같은 저장소라 바로 보임) 뒤 고친다.
모델 · effort: claude-opus-5-5 · medium
## 깨진 것(G4 로그)
1. **typecheck · build**: `apps/api/src/std-align/std-align-calc.ts(200,30): error TS2322: Type '"entity" | "attr" | "memo" | "view"' is not assignable to type 'StdAlignItemKind'` — 406kc가 model-doc `BatchReviewItem.kind`에 memo · view를 더했다. `mergeReview`는 표준 맞추기 항목(entity · attr)만 받도록 거른다(relation과 같이 건너뜀). 걸러진 종류가 오면 버리는 것이 맞는지 근거(503 공통 설계)를 보고에.
2. **통합 `apps/api/test/integration/std-align.test.ts` 3건 실패**: ‘목록 — 투영 행 · 정렬’ · ‘미리보기 — 원본에서 다시 계산’ · ‘이름 판정 — 지금 사전으로 판정 + 제안’. 원인 후보: 602s가 domain `JUDGE_RULES_VER`를 2로 올림(기대 `rulesVer: 1` ≠ 실제 2) · 602s가 표준 표시 칸을 판정 입력에 연결해 집계(todo · unreg 등)가 바뀜. **시험이 숫자를 박아 둔 것이면 상수(`JUDGE_RULES_VER`)를 읽게 고치고, 집계 차이는 602s 판정 규칙 기준으로 어느 쪽이 맞는지 확인한 뒤** 시험 또는 코드를 고친다. 제품 코드가 틀렸다고 판단하면 근거와 함께 보고(apps/api 밖은 고치지 않음).
## 검사
- npm run typecheck · npm run lint · `npm run build -w apps/api`(있으면) 
- `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/std-align` (단위가 있으면)
- `npx vitest run --config vitest.integration.config.ts apps/api/test/integration/std-align.test.ts`
- npm run api:check · npm run api:verify(생성물이 바뀌면 api:export · api:generate 뒤 커밋)
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘G4 맞춤 · opus medium · 406kc · 602s 병합 충돌’.
보고: 고친 것 · 근거 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 → worker_done.
