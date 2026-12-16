# T-P5-G6F4 P5 G6 1회차 실패 — 모델 화면 E2E 4건(BH-model-099 · 251 · 555 ~ 557 · PN-31G)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: FE(docs/impl/roles/fe.md) — apps/web. 시험 파일은 아래 4개만, 목업 · 사양과 어긋난 시험이라는 근거가 있을 때만.
- worktree t-p3-105. 먼저 `git checkout -B Jake0415/t-p5-g6f4 main`(514390d4 이후인지 `git log --oneline -3`). 그다음 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree의 배정 이름으로).
- 모델 claude-opus-5-5 · medium · 회차 처음. 난이도 L3.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
- 동시에 도는 작업: 952(e2e, t-p3-102) · G6F1(apps/collab, t-p3-103) · G6F2(e2e fixtures · states, t-p3-101) · G6F3(apps/api · worker, t-p3-104). 남의 범위 파일은 건드리지 않는다.
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.

## G6 1회차 실패(실행 폴더 D:/project/DBModeler/.trace/runs/2026-12-16T03-08-46-517Z/playwright.json) — 모두 P4 G6에서는 통과(4번은 P5 새 시험)
1. e2e/behaviors/model-g6b02.spec.ts:460 [BH-model-099] Alt+1 → 논리 캔버스 — `선택한 엔터티가 제자리(±30px)` 478줄: 107px 어긋남.
2. e2e/behaviors/model-g6b04.spec.ts:632 [BH-model-251] 속성 탭 열 — 641줄 `tr[data-a="a-amt"] td.ag-n`에 ‘· 후보’가 없음(받은 값 ‘누적금액 ACC_AMT’).
3. e2e/behaviors/req-g6b16-b.spec.ts:378 [PN-31G] 표 보기 — 434줄 `#rp`에 ‘표준 비대상 — G6B16 급여는 표준 대상 아님’이 없음(패널이 다른 엔터티 ‘사원’을 보여 줌).
4. e2e/behaviors/p5-406-model-w2.spec.ts:587 [LG-R10][BH-model-555 ~ 557] 보안 탭 ‘변경’ 창 — 116줄 `#rp-title`이 ‘주문’이 아니라 ‘W69450_ORD_M’(물리 이름) — 직렬 묶음 8건 연쇄 건너뜀.
- P5 병합(406 · 407 · 408 · 302 · 412 등 모델 화면 변경) 회귀인지, 시험 순서 · 저장된 보기 상태(마지막 보기 기억 · 논리/물리) 의존인지 먼저 가린다. 파일 하나만 단독 실행해 재현되는지부터.

## 할 일
- 재현 → 원인 → 고침. 제품 회귀면 apps/web에서 고치고 단위 시험(RED → GREEN)을 더한다. 시험이 사양(목업 · docs/ux · behaviors 행)과 어긋났다는 근거가 있으면 그 시험만 고치고 근거(목업 파일:줄)를 보고 — 단언을 약하게 하지 않는다.
- 서버(apps/api · collab) 원인이면 고치지 말고 근거와 함께 `orca orchestration ask`.

## 범위(쓰기 허용)
apps/web · apps/web/test · 위 4개 시험 파일(근거 있을 때만). 금지: apps/api · apps/collab · packages/* · 목업 · docs/* · package.json.

## 제출(G1)
npm run typecheck · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run apps/web` · E2E 4개 파일 하나씩 `--workers=1` — 명령마다 통과 · 실패 · 건너뜀 수. RED → GREEN 증거. 끝나면 커밋하고 `worker_done`(건별 원인 · 고친 위치 · 시험 수 · 남은 것 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
