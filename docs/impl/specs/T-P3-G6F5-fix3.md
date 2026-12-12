역할: fe
작업: T-P3-G6F5 수정 3(high) — worktree t-p3-112, 재리뷰 2 대상 b2294750..d66a5496
모델 · effort: claude-opus-5-5 · high   회차: 수정 3
먼저 읽기: docs/impl/roles/_common.md, 리뷰 docs/impl/reviews/T-P3-G6F5-review.md(재리뷰 2), BH-dictionary-221 · BH-outputs-008 · BH-term-wizard-082
**시간 상한 45분.**

## 할 일
1. R2-02(높음, R1-05 미해결) RequestPanel.tsx:438: 문맥 없이 A 분석 완료 → B 요청 진행 중 → A로 돌아오면 새 A 응답 전에 옛 A 결과로 담기 대기가 풀린다. 이름만이 아니라 **요청 회차**(마지막 요청 id)로 현재 분석이 끝났는지 판정한다. 응답을 늦춘 단위 시험 RED → GREEN.
2. R2-01(높음) OutputsPage.tsx:132: 403으로 뺀 사본이 같은 화면에서 권한이 돌아와 서버 목록에 다시 열람 허용으로 오면 다시 고를 수 있게 한다(제외는 그 사본의 재조회 억제에만). 단위 시험.
3. R2-03(중간) apps/web/test/outputs-g6f5.test.ts:37: 남은 [BH-outputs-008] 태그를 뗀다.
4. R2-04(중간) e2e/behaviors/term-wizard-g6f5.spec.ts:350: 같은 id의 속성이 남아 있고 고른 변경값으로 바뀌었는지 단언(undefined 비교로 통과하지 않게).
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 시작: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- packages/** · 마이그레이션을 바꿔야 하면 멈추고 ask. 이미 만들어진 기능인데 fixme만 남은 행은 fixme를 풀고 통과를 확인한다. 이번에 만들 수 없는 행은 이유와 필요한 계약을 보고에 적는다(시험은 그대로).
## 검사
typecheck · lint · 바꾼 web 시험 vitest · E2E term-wizard-g6f5 · outputs-g6f5(각각 --workers=1). trace:test · test:record 금지.
보고 → worker_done: 지적별 처리 · RED → GREEN · 통과 · 실패 · 건너뜀 수 · 커밋 해시.
