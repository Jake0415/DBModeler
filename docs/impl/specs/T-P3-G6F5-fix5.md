역할: fe
작업: T-P3-G6F5 수정 5(high, 마지막) — worktree t-p3-112, 재리뷰 4 대상 203f34d3..6192d71b
모델 · effort: claude-opus-5-5 · high   회차: 수정 5(마지막 — 뒤에는 조정자가 결정)
먼저 읽기: docs/impl/roles/_common.md, 리뷰 docs/impl/reviews/T-P3-G6F5-review.md(재리뷰 4), 목업 docs/ux/mockups/assets/app.js의 바구니 [고치기](재편집) · 도메인 추천(domGuess) 부분
**시간 상한 30분. 범위는 아래 한 건만(상태 모델 termAnalysis는 그대로 둔다).**

## 할 일
1. R4-01(높음, 수정 4 회귀) RequestPanel.tsx:409: 바구니 [고치기]로 행을 불러오면 재분석은 하되, 행에서 불러온 **도메인을 보존**한다(분석이 끝나도 추천값 domGuess로 덮지 않음). 다른 이름의 행을 불러올 때도 같다 — 목업의 재편집 동작을 확인해 맞춘다(사용자가 이름을 직접 바꿀 때의 추천 동작은 그대로). 단위 시험 RED → GREEN(같은 이름 · 다른 이름 두 경우).
2. (중간, 쉬우면) R4-02 outputs-g6f5-page.test.ts:182: 버전 목록 조회 성공을 관찰한 뒤 403 응답을 풀어 순서를 보장.
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 시작: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- packages/** · 마이그레이션을 바꿔야 하면 멈추고 ask. 이미 만들어진 기능인데 fixme만 남은 행은 fixme를 풀고 통과를 확인한다. 이번에 만들 수 없는 행은 이유와 필요한 계약을 보고에 적는다(시험은 그대로).
## 검사
typecheck · lint · 바꾼 web 시험 vitest · E2E dictionary-g6f5 · term-wizard-g6f5(각각 --workers=1). trace:test · test:record 금지.
보고 → worker_done: 처리 · RED → GREEN · 통과 · 실패 · 건너뜀 수 · 커밋 해시.
