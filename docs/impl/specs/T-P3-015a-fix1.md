역할: fe
작업: T-P3-015a 수정 1 (리뷰 1: 치명 0 · 높음 4 · 중간 2) + 서버 몫 fixme 풀기   모델 · effort: claude-opus-5-5 · medium
worktree: t-p3-015a — **조정자가 main 00807da6(014b 서버 포함)을 이 브랜치에 병합해 뒀다.** 먼저 `npm run build`와 worktree DB 마이그레이션을 확인한다(scripts/worktree-env.ps1, 필요하면 이 worktree DB만 -Reset -Seed).
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**. 시험 먼저 → RED → GREEN.
범위: 015a와 같다. 계약 · 서버(packages/** · apps/api · collab · worker)를 바꿔야 하면 멈추고 ask. 015b가 CheckPanel.tsx · ModelPage.tsx를 크게 고쳤고 곧 main에 들어간다 — 두 파일은 꼭 필요한 줄만.

## 판단(조정자)
- ‘여는 순간 첫 기준 자동 저장’은 목업 2764를 따른 것으로 **받아들인다.** 대기 0건 + 내 물리 편집만일 때 자동 반영도 받아들인다(아래 1의 조건에서만). 525 문구는 동작 목록대로 둔다.

## 고친다
1. **[01 높음] usePhysSync.ts:134** — 자동 반영이 동료의 논리 변경까지 반영할 수 있다. 기준 조회가 끝났고 **내가 확인한 저장 순번 = 서버 순번**일 때만 자동 반영하고, 아니면 대기로 남긴다.
2. **[02 높음] usePhysSync.ts:94** — 쓰기가 없던 응답(same: true)의 seq를 serverSeq로 채택하지 않는다(근거 reflect.ts:20 · submit-flow.ts:88).
3. **[03 높음] WorkPanel.tsx:138** — 완전히 지우기가 409 changed면 응답의 최신 묶음을 보이고, 문서가 따라올 때까지 다시 확인을 막는다(BH-model-516).
4. **[04 높음] useDictLinks.ts:13** — 사전이 바뀌었을 때(이미 있는 사전 변경 알림 · 무효화 통로)와 표준 이름이 바뀌었을 때 연결 판정을 다시 읽는다(BH-model-536 · 목업 607). 폴링은 새로 만들지 않는다.
5. **[05 · 06 중간, 시험]** g6b07-b 512 · 513은 동기화 행이 실제로 있는 상태에서 단언, g6b06 427은 F2로 새로 뜬 안내를 단언.
6. **014b 서버가 들어왔으니 fixme를 푼다**: g6b07-b 502(동기화 신청 막음) · p3cov 268 · 281(ddl-042 · 044) · 떼어 둔 508/500 작업본 DDL · 536 준수율 +1 · 신청 422. 516 보기 배치(collab trash의 views.pos)는 서버 원인이니 남긴다.
7. **E2E 영향 확인**: 첫 기준 자동 저장 + 014b 신청 재검사 때문에 ‘편집 → 신청’을 하는 기존 E2E가 422가 될 수 있다. 확정 신청을 하는 E2E 파일(grep으로 찾는다 — behaviors · scenarios)을 **하나씩** 돌려 보고, 실패하면 시험 준비 단계(물리에 반영)를 더해 고친다. 시나리오 파일은 고치지 말고 실패 목록만 보고한다.

## 검사(G1)
typecheck · lint · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 web 시험>` · E2E는 **파일 하나씩 `--workers=1`, 여유 메모리 4GB 이상일 때**(g6b06 · g6b07-b는 이번에 파일 전체). 명령마다 통과 · 실패 · 건너뜀 수. **trace:test · test:record 금지.** 보고 → worker_done: 항목별 결과 · RED→GREEN · 수 · 커밋 해시.
