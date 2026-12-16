# T-P5-G6F2 P5 G6 1회차 실패 — 위험 겸임 사유(riskyWhy) 시험 준비 · P5 상태 시험(MS-db-catalog · MS-import) 풀기

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: 역할 시나리오 QA(docs/impl/roles/scenario-qa.md) — e2e/* · scripts/states-gen.mjs(+ 그 시험).
- worktree t-p3-101. 먼저 `git checkout -B Jake0415/t-p5-g6f2 main`(514390d4 이후인지 `git log --oneline -3`). 그다음 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree의 배정 이름으로).
- 모델 claude-opus-5-5 · medium · 회차 처음. 난이도 L2.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
- 동시에 도는 작업: 952(e2e excel-import · outputs, t-p3-102) · G6F1(apps/collab 통합 시험, t-p3-103) · G6F3(알림 · 메일, t-p3-104) · G6F4(모델 화면, t-p3-105). 남의 파일은 건드리지 않는다.
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.

## G6 1회차 결과(실행 폴더 D:/project/DBModeler/.trace/runs/2026-12-16T03-08-46-517Z/playwright.json)
1. 같은 원인으로 3건 실패: `400 VALIDATION_REQUIRED_INPUT ‘위험한 겸임 사유를 입력하세요’ field riskyWhy`(e2e/fixtures/p3cov-data.ts:47 `ok()`에서 던짐). T-P5-001 · 002(e4cf48d6)가 위험 조합 겸임에 사유를 필수로 만든 뒤 시험 준비가 사유를 보내지 않는다.
   - behaviors/p4-205-approvals-deleg.spec.ts:344 [BH-approvals-033][R-08] — ‘town2 역할 더하기’(349줄)
   - behaviors/p4-g6s5-confirm.spec.ts:70 [N-02] — ‘town2 수정’ (같은 직렬 묶음 2건 연쇄 건너뜀)
   - scenarios/s10-delegation.spec.ts:324 [S-10][R-08] ⑦ — ‘tda2 수정’ (연쇄 건너뜀 2건)
2. P5 배정 상태 시험이 아직 fixme: e2e/states/mockup-states.spec.ts의 MS-db-catalog-1 ~ 14(15건) · MS-import-1. 생성기 scripts/states-gen.mjs:292 `mergedTasks`에 P5 작업이 없어서다(F-1046 · F-970 — 단계 작업이 병합되면 더하고 `npm run e2e:states:gen`으로 다시 만든다). P6 배정 행(MS-ops-status-1 ~ 5)은 그대로 fixme.

## 할 일
1. 위 3건: 위험 조합 사유를 **계약대로** 보낸다(계약 · API에서 riskyWhy가 필요한 조건 · 칸을 확인 — packages/contract의 iam-users 조각). 공용 준비 함수가 있으면 그 한 곳에서. 시험의 단언 · 추적 ID는 바꾸지 않는다. 사유를 보낸 뒤 감사 · 화면에 사유가 남는 동작이 그 시험의 단언과 부딪치면 보고.
2. mergedTasks에 MS-db-catalog · MS-import 행의 배정 P5 작업(assign.json의 행 tasks — 모두 main 병합됐는지 `git log main --oneline --grep`로 확인)을 더하고 `npm run e2e:states:gen`으로 다시 만든다. scripts/test/states-gen.test.ts가 통과해야 한다.
3. 풀린 상태 시험을 실행해 통과시킨다. 실패가 시험 준비(catalog-setup.ts · mock-data.ts · stateOptions) 문제면 고치고, 제품 결함이면 고치지 말고 재현 방법과 함께 보고(fixme로 되돌리지 않는다 — 조정자가 결정).

## 범위(쓰기 허용)
e2e/fixtures · e2e/behaviors(위 두 파일) · e2e/scenarios/s10-delegation.spec.ts · e2e/states · scripts/states-gen.mjs · scripts/test/states-gen.test.ts. 금지: apps/* · packages/* · 목업 · docs/* · package.json.

## 제출(G1)
npm run typecheck · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run scripts/test/states-gen.test.ts` · E2E 파일 하나씩 `--workers=1`: p4-205-approvals-deleg · p4-g6s5-confirm · s10-delegation · states/mockup-states(`-g "MS-db-catalog|MS-import"`) — 파일마다 통과 · 실패 · 건너뜀 수. 끝나면 커밋하고 `worker_done`(항목별 고친 위치 · 시험 수 · 찾은 제품 결함 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
