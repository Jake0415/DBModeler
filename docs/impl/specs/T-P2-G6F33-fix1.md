역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F33-review.md, 처음 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F33.md, 결정 D-091(덧붙임 4)
작업: T-P2-G6F33 수정 1 — 같은 worktree · 브랜치(t-p2-g6f33 · Jake0415/t-p2-g6f33, 마지막 8d2ec790)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| 01(높음) model-grid-page.test.ts:330 대기 상한이 5초 → 제품 상수 두 배(6초, 상수 따라 늘어남) | **고친다** — 가짜 시계는 유지하되 상한은 기존 5초(제품 상수와 독립)로 |
| 02(중간) toJSON이 Node.prototype에 붙어 trace:test에서만 JSON.stringify(요소) 결과가 달라짐(G4와 관문 결과가 갈릴 수 있음) | **고친다** — 변환을 Allure 직렬화에만 적용(예: allure serialize 경로만 감싸기 · replacer). 일반 JSON.stringify · vitest 실패 진단은 그대로임을 시험으로 |
| 03(중간) 비공개 registerSetupFile 덮어쓰기 — 버전이 바뀌면 조용히 빠짐 | **고친다** — 공개 onInit 경로에서 설정 파일이 실제 등록되는지 시험하고, 등록 못 하면 시작 때 분명한 오류(관문이 다시 원인 모르게 멈추지 않게) |
| 04(낮음) finally 안 cleanup 예외 시 useRealTimers 못 감 | **고친다** — 안쪽 finally로 실제 시계 복원 보장 |

## 검사
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web scripts/test/allure-vitest-dom-safe.test.ts` · 처음 보고의 재현(G4 조건 + allure 리포터로 10개 대상 파일) 한 번 더 — 멈춤 0 · 실패 0. 출력은 파일로 받아 `grep -a "Test Files\|Tests \|FAIL"`만. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄, 명령별 통과/실패/건너뜀 수, 커밋 해시.
