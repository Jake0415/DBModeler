# T-P4-G4F3 G4 단위 시험 실패 3건(main 9dad62b5)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-109(main 9dad62b5에 맞춰 둠). 이 작업 브랜치 Jake0415/t-p4-g4f3가 아니어도 지금 브랜치에서 커밋. 모델 claude-opus-5-5 · medium. 역할 be(apps/api · apps/worker) + fe 시험 한 곳. G4 로그: C:/Users/ysh/AppData/Local/Temp/g4v.log(읽기만).
- 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1` (DB 필요 없으면 생략 가능).

## 실패 3건
1. **apps/worker/test/outbox.test.ts [ARCH-13.5]** — @neodb/domain OUTBOX_TOPICS에 T-P4-301이 auth.break_glass · org.admin_request를 더했는데 worker의 outbox.dispatch 정의 topic 목록에 없다. → worker 정의를 domain과 맞춘다. 실제 보내기(알림 · 메일)는 T-P4-302 · 303이 만든다 — 이 작업은 **목록 · 재시도 규칙 일치까지만**, 처리기가 꼭 필요하면 '아직 처리기 없음'으로 행을 실패 처리하지 말고 다음 시도로 넘기는 가장 작은 자리만 두고 보고에 적는다(302 · 303이 이어받음). 단언은 바꾸지 않는다.
2. **apps/api/test/openapi.test.ts '같은 코드면 같은 글자'** — 커밋된 앱 문서와 생성 결과가 다르다(AUTH_SSO_ONLY 줄 등). → `npm run api:generate`로 다시 만들어 실제 차이(줄 끝 말고)를 확인하고 커밋한다. 생성 쪽에 AUTH_SSO_ONLY가 빠지는 것이 원인이면 apps/api 오류 코드 목록이 계약(auth-sso 조각)과 맞지 않는 것 — 계약을 고치지 말고 앱 쪽을 계약에 맞춘다. 손으로 생성물을 고치지 않는다.
3. **apps/web/test/outputs-page.test.ts [TP2703b-03]** — 만들기 403 FORBIDDEN_SCOPE 뒤 /error?code=403&need=… 대신 /error?code=404로 간다. → 원인을 찾는다(최근 병합 102 · 102f · 104 · 301의 오류 경로 · 범위 처리 변경 가능성). 시험 파일만 두 번 따로 돌려 불안정인지 먼저 확인하고, 결함이면 고친다(단언 약화 금지 — 403 화면 기대 그대로).

## G1
`npm run build`(worktree) 뒤 `VITEST_MAX_FORKS=2 npx vitest run apps/worker/test/outbox.test.ts apps/api/test/openapi.test.ts apps/web/test/outputs-page.test.ts` · 바꾼 경로 vitest · `npm run lint` · typecheck. 명령마다 통과 · 실패 · 건너뜀 수. 커밋 메시지: `🧪 fix(g4): T-P4-G4F3 …` + `opus-5-5 medium · 처음`.
