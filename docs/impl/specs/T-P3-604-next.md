역할: fe
작업: T-P3-604 이어서 — main 합치기 · 생성 타입 · E2E   모델 · effort: claude-opus-5-5 · medium
worktree: t-p3-301(527d46b9에 이어서)
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 시작: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- packages/** · 마이그레이션을 바꿔야 하면 멈추고 ask. 이미 만들어진 기능인데 fixme만 남은 행은 fixme를 풀고 통과를 확인한다. 이번에 만들 수 없는 행은 이유와 필요한 계약을 보고에 적는다(시험은 그대로).
- **이번에는 main(a198ce03)을 이 브랜치에 합친다**(조정자 허용 — 602a · 049가 들어 있다). main 말고 다른 브랜치는 합치지 않는다.
1. main을 합치고 typecheck를 0으로: 지시서 9번(ApprovalCreate.items · redo.ts 등 형 오류, 시험 파일 포함).
2. port.ts를 생성 타입(@neodb/api-client)으로 바꾼다(동작 변화 없이).
3. 시작 절차(worktree-env · e2e:db:reset) 뒤 E2E를 쓴다: MS-std-common-1과 BH-std-common-* 가운데 실제 서버로 확인할 것(새 판 올리기 → 비교 → 고르기 → 신청 → 결재 → 반영 → 이전 판 보기 · 409 · 권한별 숨김/흐림). 이미 있는 시험 표본 파일 · 픽스처가 있으면 그것을 쓴다. 새 판 xlsx는 시험이 만들어 올린다.
4. 실제 화면을 목업(std-common.html)과 글 · 배치로 견주고 큰 차이만 고친다(작은 차이는 보고). 사전 화면의 반려 바구니 복원(basketRestore)에 공통표준 문서가 섞이지 않는지 확인한다.
5. 제품 결함은 시험 먼저 고친다. 서버 결함(apps/api · worker의 common-editions)은 고치지 말고 근거와 함께 보고.
- **동시에 리뷰어가 4df8027c..527d46b9를 읽는 중이다**(커밋을 다시 쓰거나 force 하지 않는다).

## 검사(G1)
typecheck · lint · 바꾼 범위 vitest · 커버리지 80% · E2E 새 파일. 명령마다 통과 · 실패 · 건너뜀 수. 보고 → worker_done.
