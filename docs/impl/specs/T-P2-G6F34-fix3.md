역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 수정 2 지시서 docs/impl/specs/T-P2-G6F34-fix2.md, 재리뷰 docs/impl/reviews/T-P2-G6F34-rereview2.md
작업: T-P2-G6F34 수정 3 — 재리뷰 2 높음 2(R1-02 덜 고침 · 이번 수정 회귀)
난이도: L3 (제품 · E2E — 수정 5회까지)
모델 · effort: claude-opus-5-5 · **high**   회차: 수정 3
worktree: 기존 t-p2-g6f34(환경 준비됨). db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 고칠 것(막는 실패) — 모두 apps/web/src/pages/approvals/checkPort.ts 124 ~ 125줄 부근
1. **TPG6F34-R2-01 (높음)**: 용어 상세가 200이어도 relations.domain에서 도메인 이름을 얻지 못하면 도메인 없이 POST를 보낸다. 고침: 도메인이 필요한 용어인데 지금 도메인을 확정하지 못하면(실패 · 빈 값 모두) 그 재검사는 ‘검사 제외’(옛 통과 지움). 단위 시험 RED→GREEN(200 + domain 없음 → 검사 제외, POST 0회).
2. **TPG6F34-R2-02 (높음 — 회귀)**: 반려 표시 한 번에 상세 GET을 최대 999건 동시에 시작하고, 도메인 칸이 없는 엔터티 용어(ST-R06)까지 조회하며, 한 건만 실패해도 전체가 제외된다. 고침:
   - 조회 대상을 **도메인이 필요하고 변경 칸에 도메인이 없는 용어**로 좁힌다(엔터티 용어 · 이미 after.dom이 있는 행 · 단어 제외).
   - 동시 요청 수 제한 — 이미 있는 apps/web/src/pages/dictionary/limit.ts(makeLimit)를 재사용, 상한 6. 반려 표시를 다시 바꾸면 이전 묶음의 남은 조회는 취소.
   - 같은 항목은 한 번만 조회(캐시/중복 제거).
   단위 시험 RED→GREEN: ① 엔터티 용어 · after.dom 있는 용어는 GET 0회 ② 동시 GET ≤ 6 ③ 필요한 용어 하나가 실패할 때의 처리(전체 제외 — 이 동작을 지키되 조회 대상이 좁아졌는지 확인).
- 근거: 목업 approvals.html 415 · 471 · 644(반려 표시를 반영한 묶음으로 다시 검사), D-072(권한 없으면 검사 제외).

## 범위
- checkPort.ts와 그 단위 시험(필요하면 limit.ts import만). 다른 파일 금지.

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 web 시험 파일>` · `npx playwright test e2e/behaviors/approvals-g6b10.spec.ts`(실패 0 · 건너뜀 0). 출력은 파일로 받아 `grep -a`로 요약만. 시도는 3번 · 30분 안에서(Playwright 실행 시간 제외).
보고 → `worker_done`: 지적별 고친 파일 · 줄, RED→GREEN, 명령별 통과/실패/건너뜀 수, 커밋 해시.
