역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, docs/impl/roles/qa.md(E2E 규칙), 원래 지시서 docs/impl/specs/T-P2-G6F35.md, 리뷰 docs/impl/reviews/T-P2-G6F35-review.md, 결정 D-090 · D-091 덧붙임 12
작업: T-P2-G6F35 수정 1 — 리뷰 높음 4건(TPG6F35-01 ~ 04) + 관문 안정 중간 1건(06)
난이도: L3 (제품 · E2E — 수정 5회까지)
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
worktree: 기존 t-p2-g6f35(환경 준비됨). db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 고칠 것(막는 실패)
1. **TPG6F35-01 (높음)** e2e/behaviors/model-g6b01.spec.ts 545줄: 가져오기 화면 fixme의 제목에 P2 행 태그 `[BH-model-041]`이 남아 G6에서 건너뜀 실패가 된다(D-090 보류 예외 = 제목의 행 태그가 모두 뒤 단계). 고침: 그 fixme의 태그를 뒤 단계(P5) 행으로 바꾼다 — 단언 내용에 맞는 행은 **BH-import-015**(들어온 영역이 미리 골라짐) · **BH-import-022**([취소] → model?area=). 두 행 모두 assign.json에서 P5. `[BH-model-041]`은 메뉴 이동 시험(위 test)에만 남긴다. 주석에 근거(D-090 · 01-task-list P5 W2) 유지.
2. **TPG6F35-02 (높음)** model-g6b01.spec.ts 964줄 [BH-model-063]: 063만 골라 실행하면 043이 엔터티를 넣지 않아 v2는 ‘작업 전’인데 ‘작업 중’을 기대한다(순서 의존). 고침: 063이 스스로 v2 상태를 준비하고(앞 시험에 기대지 않음 · DB 직접 insert 금지 — 화면이나 API로), 그 상태에 맞는 배지를 목업 app.js 701 ~ 713 규칙대로 단언. `npx playwright test e2e/behaviors/model-g6b01.spec.ts -g "BH-model-063"` 단독 실행 통과를 보고에 넣는다.
3. **TPG6F35-03 (높음)** apps/web/src/pages/model-confirm/confirmRules.ts 375줄 blockOnlyEnded: 끝난 연결 신청과 같은 속성에 다른 막음(예: 중복 물리명 dupCol)이 있어도 속성 ID가 같다는 이유로 반려 · 회수 안내가 먼저 나온다. 덧붙임 12 = **막음이 모두** 끝난 신청에서 온 표준 막음일 때만 반려 · 회수 안내. 고침: 막음 종류(원인)별로 판정 — 끝난 신청에서 온 표준 막음 외의 막음이 하나라도 있으면 모델 검증 안내 우선. 단위 시험 RED→GREEN(같은 속성에 끝난 신청 막음 + dupCol).
4. **TPG6F35-04 (높음)** apps/web/src/pages/model-confirm/ConfirmButton.tsx 129줄 ‘v<기준> 확정본과 비교’: 옛 형식 확정 사본(원본 본문 없음 — 마이그레이션 0009_snapshots_exports.sql 97 ~ 105)을 빈 모델로 세어 전부 추가 · 변경 없음으로 안내한다. 고침: 사본의 meta.origin · 본문 형식을 확인해 비교할 수 없는 사본이면 목업 model.html 2811의 읽기 실패 토스트. 단위 시험 RED→GREEN(옛 형식 사본 → 실패 토스트, 비교 결과 안내 없음).

## 함께 고칠 것(관문 안정)
5. **TPG6F35-06 (중간)** e2e/fixtures/import-worker.ts 12 ~ 31줄 · model-g6b04.spec.ts 54줄: worker 준비가 시간 초과면 프로세스를 띄운 채 핸들을 돌려주지 않아 종료 훅이 정리하지 못한다. 고침: **import-worker.ts의 준비 실패 정리(자식 종료 후 다시 던지기)는 G6F36 수정 1이 고친다 — 이 작업에서는 import-worker.ts를 고치지 않는다**(main 병합 뒤 반영 확인). 이 작업은 model-g6b04 등 맡은 파일에서 종료 훅의 worker 정리는 finally로(다른 정리 실패와 무관하게). 관문에서 남는 프로세스가 없게.
- 중간 05([시점 비교 열기] 토스트 동작) · 07(278 정규식에 ‘(Oracle 전용)’까지 단언)은 followups F-817 · F-818 — 고치지 않아도 된다.

## 범위
- apps/web · 맡은 시험 파일(model-g6b01 · model-g6b04 등 원래 지시서의 파일) (e2e/fixtures/import-worker.ts는 고치지 않음 — G6F36 몫). 다른 공용 도우미 · 목업 · 계약이 필요하면 ask.

## 검사(G1 — 고친 범위만)
- 먼저 main을 병합.
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/src/pages/model-confirm` · `npx playwright test e2e/behaviors/model-g6b01.spec.ts e2e/behaviors/model-g6b04.spec.ts`(실패 0 · fixme 외 건너뜀 0) · 063 단독 실행. 출력은 파일로 받아 `grep -a`로 요약만. 시도는 3번 · 60분 안에서(Playwright 실행 시간 제외).
보고 → `worker_done`: 지적별 고친 파일 · 줄, RED→GREEN, 명령별 통과/실패/건너뜀 수, 커밋 해시.
