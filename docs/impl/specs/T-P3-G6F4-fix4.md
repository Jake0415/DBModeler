역할: fe
작업: T-P3-G6F4 수정 4(high) — worktree t-p3-111, 재리뷰 3 대상 24578baf..39478aa0
모델 · effort: claude-opus-5-5 · high   회차: 수정 4
먼저 읽기: docs/impl/roles/_common.md, 리뷰 docs/impl/reviews/T-P3-G6F4-review.md(재리뷰 3), BH-excel-import-026(docs/impl/trace/behaviors/excel-import.json), 목업 excel-import.html의 dragging · .drop 스타일
**시간 상한 30분.** 못 하면 BH-excel-import-026 태그를 빼고(단언은 약하게 하지 말고) 보고에 이유를 적는다.

## 할 일(한 건)
1. G6F4-R3-01(높음) e2e/behaviors/excel-import-g6f4b.spec.ts:107 — 지금은 body.dragging 클래스와 기본 점선만 보아, 1단계 띠 강조 스타일을 지워도 통과한다. 페이지 위로 파일을 끌기 **전후**의 1단계 띠 테두리색 또는 배경색(getComputedStyle)이 목업 강조 값으로 바뀌는지 단언한다. dropEffect 단언은 그대로 둔다.
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 시작: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- packages/** · 마이그레이션을 바꿔야 하면 멈추고 ask. 이미 만들어진 기능인데 fixme만 남은 행은 fixme를 풀고 통과를 확인한다. 이번에 만들 수 없는 행은 이유와 필요한 계약을 보고에 적는다(시험은 그대로).
## 검사
typecheck · lint · E2E excel-import-g6f4b(--workers=1). 제품 강조 스타일을 잠깐 지워 RED가 되는지 확인(되돌림). trace:test · test:record 금지.
보고 → worker_done: 처리 · RED → GREEN · 통과 · 실패 · 건너뜀 수 · 커밋 해시.
