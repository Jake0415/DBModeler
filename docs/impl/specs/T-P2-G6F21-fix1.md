역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F21-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F21.md, 목업 docs/ux/mockups/import-excel.html 296 · 393 ~ 394 · 582(목업 = 사양)
작업: T-P2-G6F21 수정 1 — 같은 worktree · 브랜치(t-p2-g6f21 · Jake0415/t-p2-g6f21, 마지막 b1e894a3)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/be.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. **명령은 한 줄짜리 단순 명령만(heredoc · 긴 && 묶음 금지), 파일 수정은 Edit/Write 도구로. 다른 worktree의 DB 접속을 끊지 않는다(pg_terminate_backend 금지).**

## 조정자 판정 — 변환은 ‘관계 타입 판정’에만
| 지적 | 판정 |
|---|---|
| 01(높음) — 변환된 확정본 속성이 적용까지 전달돼 참조 엔터티에 VARCHAR2가 저장됨(plan-context.ts 151 → model-imports.service.ts 351 · 408 → model-doc import-build.ts 163). 목업 582는 원본 타입 그대로 복사 | **고친다** — 적용 · 참조 복사에는 원본 속성. 시험: 050 통합에 적용 뒤 참조 엔터티 타입 = 원본(V) |
| 02(높음) — 작업본을 변환한 뒤 fileDiff를 계산해 모델 V(10) ↔ 파일 VARCHAR2(10) 타입 차이 표시가 사라지거나 길이 차이로 바뀜(plan-context.ts 150 · worker 134, rules model-def-plan.ts 93 · 목업 296) | **고친다** — fileDiff는 원본 타입으로, FK 타입 계열 비교 때만 매핑 적용(rules를 바꿔야 하면 멈추고 묻는다 — packages 금지). api · worker 두 사본 같게. 시험: V(10) ↔ VARCHAR2(10) 타입 차이 그대로 |
| 03(중간) — 056 통합이 asReference로 고른 뒤에도 take false · 경고 유지인지 안 봄 | **함께 고친다**(시험만) — 그 부모를 asReference에 넣고 다시 계획 → take false · REF_OTHER_UNAVAILABLE |

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/model-imports` · worker intake 시험 · 통합: model-imports
- RED → GREEN 증거(01 · 02). 여유 메모리 6GB 이상이면 `npx playwright test e2e/behaviors/std-import-g6b14-b.spec.ts -g "050|056" --workers=1` 1번. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
