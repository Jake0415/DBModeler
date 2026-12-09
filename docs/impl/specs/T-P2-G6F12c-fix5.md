역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 4 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F12c-rereview4.md, 수정 4 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c-fix4.md
작업: T-P2-G6F12c 수정 5(마지막 회차) — 같은 worktree · 브랜치(t-p2-g6f12c · Jake0415/t-p2-g6f12c, 마지막 7ca01d28)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · **high** (수정 5)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| R4-01(높음) — PUT 대기 중 포커스 GET이 **같은** 작성 상태(done rev2)를 돌려줘도 workSeq가 올라, 이어 온 409 work null이 applyWork로 넘어가 버려짐(ModelPage.tsx 375 · 382 · 459) | **고친다** — workSeq는 화면 작성 상태가 **실제로 달라질 때만**(버전 · rev · 상태 중 하나라도 다를 때) 올린다. 같은 값 반영은 올리지 않는다. 시험: done rev2 화면 → PUT 대기 → 포커스 GET 같은 done rev2 → 409 work null → 배지 · 버튼 ‘기록 없음’ 상태 · 재시도 expectRev 0. 기존 수정 4 · R2-05 시험 유지 |
- 이번이 마지막 회차다. 범위를 넓히지 않는다.

## 범위
- apps/web/src/pages/model/ModelPage.tsx + test/model-work.test.ts만.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model- apps/web/test/work-rules.test.ts`
- RED → GREEN 증거(새 시험). E2E는 돌리지 않는다. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
