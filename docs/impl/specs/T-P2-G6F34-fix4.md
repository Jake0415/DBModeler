역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 수정 3 지시서 docs/impl/specs/T-P2-G6F34-fix3.md, 재리뷰 docs/impl/reviews/T-P2-G6F34-rereview3.md, 결정 D-091 덧붙임 25
작업: T-P2-G6F34 수정 4 — 재리뷰 3 높음 1(R3-01 회귀)만
난이도: L3 (제품 · E2E — 수정 5회까지)
모델 · effort: claude-opus-5-5 · **high**   회차: 수정 4
worktree: 기존 t-p2-g6f34(환경 준비됨). db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 고칠 것(막는 실패)
1. **TPG6F34-R3-01 (높음 — 회귀)** apps/web/src/pages/approvals/checkPort.ts 155줄: 일시적인 GET 500을 `null` 성공값으로 무기한 캐시해, 서버가 복구된 뒤에도 그 용어가 다시 조회되지 않고 전체 검사가 계속 ‘검사 제외’로 남는다. 고침: 실패는 성공값으로 저장하지 않는다(react-query에서 오류로 두기 — throw). 확정한 도메인 이름은 재사용, 실패한 조회는 다음 반려 표시 변경(또는 재시도) 때 다시 조회. 200 + 빈 이름은 지금처럼 ‘검사 제외’(이건 서버 값이 확정된 경우라 캐시 가능 — 판단을 주석에). 단위 시험 RED→GREEN(첫 조회 500 → 검사 제외 → 반려 표시 변경 → 200 → 재검사 POST 1회 · 결과 표시).
- **이 한 건만.** 다른 정리 · 리팩터링 금지(D-091 덧붙임 25 — 묶음 재구성 자체는 F-828 P3로 서버에 옮김).
- 낮음 R3-02(대기 중 문구)는 F-829 — 고치지 않는다.

## 범위
- checkPort.ts와 그 단위 시험만.

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/g6f34-fix3.test.ts <새 시험>` · `npx playwright test e2e/behaviors/approvals-g6b10.spec.ts`(실패 0 · 건너뜀 0). 출력은 파일로 받아 `grep -a`로 요약만. 시도는 3번 · 30분 안에서(Playwright 실행 시간 제외).
보고 → `worker_done`: 고친 파일 · 줄, RED→GREEN, 명령별 통과/실패/건너뜀 수, 커밋 해시.
