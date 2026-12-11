역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, docs/impl/specs/T-P3-304.md · T-P3-304-fix1.md, 서버 보고 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-302-report.md, C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-304-fix1-report.md
작업: T-P3-304 잇기 — 302(서버)가 main에 들어왔다. 검수 기준 화면을 실제 서버에 잇고 E2E를 통과시킨다
난이도: L2   모델 · effort: claude-opus-5-5 · medium   회차: 잇기(회차로 세지 않음)
worktree: t-p3-304(23af2655). 먼저 `git merge 02b9ad22`(main 커밋, 허용) → `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`(시험 TEMPLATE을 새로 뜬다).
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i · 스크립트 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다(아래에 적힌 main 커밋 하나만).** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**. **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 4GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지.
범위: apps/web · e2e/behaviors · 해당 시험. 계약 · 서버를 바꿔야 하면 멈추고 ask.

## 할 일
1. `pages/rules/policyPort.ts`의 손으로 쓴 타입을 생성 클라이언트로 바꾼다.
2. **정정: 승인은 낸 때가 아니라 최신 검수 기준으로 다시 판정한다**(31-inspection-policy-v2 §5). 화면 글 · 안내가 반대로 되어 있으면 고친다. 승인 409 detail의 rulesVerAtSubmit · rulesVer를 보인다.
3. 엑셀 결과에서 한 행 고치기가 409 CONFLICT_STATE(detail.reason = 'policy')이면 [다시 검증]을 안내한다. 보류를 풀면 묶음이 스스로 ‘읽는 중’으로 바뀔 수 있다.
4. 아직 기본 기준 상수를 쓰는 화면을 서버 기준으로: DictGridPage · RequestPanel · check.ts · modelCheckPort · CompBar · excel-import/review. (117 작업이 `pages/excel-import`를 함께 고치고 있다 — 겹치는 곳은 이어 붙이는 줄만.)
5. E2E: rules.spec.ts(19건) · model-g6b06의 450 · 지적 03(엑셀 왕복)을 실제 서버에서 통과시킨다. 이제 통과하는 fixme는 푼다.

검사: typecheck · lint · 바꾼 범위 vitest · 위 E2E. 명령마다 통과 · 실패 · 건너뜀 수. **trace:test · test:record 금지.** 보고 → worker_done: 항목별 결과 · 남은 제품 결함 · 커밋 해시.
