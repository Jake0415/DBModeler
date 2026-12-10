역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, docs/impl/roles/qa.md(E2E 규칙), 원래 지시서 docs/impl/specs/T-P2-G6F36.md, 리뷰 docs/impl/reviews/T-P2-G6F36-review.md, 결정 D-091 덧붙임 18
작업: T-P2-G6F36 수정 1 — 리뷰 높음 2건(TPG6F36-01 · 02) + 관문 안정 중간 2건(04 · 05)
난이도: L3 (제품 · E2E — 수정 5회까지)
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
worktree: 기존 t-p2-g6f36(환경 준비됨). db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 고칠 것(막는 실패)
1. **TPG6F36-01 (높음)** apps/web/src/pages/model/views/useModelG.tsx 143줄 부근: 속성 이름을 바꿔도 이전 서버 판정(용어 · 도메인)이 같은 ID에 붙고, 행 수가 같으면 폴링도 끝나 새 이름이 옛 용어 · 도메인으로 보일 수 있음(BH-model-389 · 390, 설계 §13.3, AttrGrid의 판정 입력 지문 검사와 같은 원칙). 고침: 현재 입력(이름 등)과 일치하는 판정만 입히고, 불일치 행이 있으면 한도 안에서 다시 조회(무한 폴링 금지). 단위 시험 RED→GREEN(이름 바꾼 뒤 옛 판정이 안 붙음).
2. **TPG6F36-02 (높음)** e2e/behaviors/model-g6b07-b.spec.ts 1068줄 부근 [BH-model-522]: 두 화면이 모두 빈 상태가 되어도 통과할 수 있음. 덧붙임 18은 알림 단언만 보류 — ‘선택한 시점으로 복원 + 동료 화면 반영’은 P2에서 확인해야 함. 고침: 복원 전에 선택한 시점의 기대 상태(엔터티 · 속성 이름 등 구체 값)를 확정하고, 복원 뒤 두 화면을 각각 그 값과 대조. 빈 상태로는 통과하지 않음을 확인.

## 함께 고칠 것(관문 안정 — 중간이지만 관문 실행에 영향)
3. **TPG6F36-04** e2e/behaviors/ddl-ms-g6b15.spec.ts 763줄 [BH-login-018]: 서버 저장 폴링 전 고정 3초 대기 제거 — 폴링을 바로 시작하고, 실패할 때만 진단 수집.
4. **TPG6F36-05** e2e/behaviors/model-g6b07-a.spec.ts 60줄: 판정 worker 시작이 시간 초과로 실패해도 자식 프로세스를 정리하고, 종료 훅에서 worker 종료를 finally로 보장(API 컨텍스트 정리 실패와 무관하게). 관문에서 남는 프로세스가 없게.
- 중간 03(도메인 조회 51번째부터 누락 · 옛 도메인 우선) · 06(보기 삭제 토스트 종류 info)은 followups F-815 · F-816 — 고치지 않아도 된다.

## 범위
- apps/web · 맡은 시험 파일(model-g6b06 · g6b07-a · g6b07-b · ddl-ms-g6b15). e2e/fixtures 공용 도우미가 필요하면 ask.

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 web 시험 파일>` · `npx playwright test e2e/behaviors/model-g6b07-b.spec.ts e2e/behaviors/model-g6b07-a.spec.ts e2e/behaviors/ddl-ms-g6b15.spec.ts e2e/behaviors/model-g6b06.spec.ts`(실패 0 · fixme 외 건너뜀 0). 먼저 main을 병합. 출력은 파일로 받아 `grep -a`로 요약만. 시도는 3번 · 60분 안에서(Playwright 실행 시간 제외).
보고 → `worker_done`: 지적별 고친 파일 · 줄, RED→GREEN, 명령별 통과/실패/건너뜀 수, 커밋 해시.
