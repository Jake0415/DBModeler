# T-P4-G6S9 P4 G6 수정 ⑨ — 공통표준 소관기관 표시 · 후보 재검토 알림(G6S6에서 찾은 제품 결함)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: FE + BE(제품 작업 — 수정 5회까지)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-112, 브랜치 Jake0415/t-p4-g6s9(G6S6 브랜치 864b367c 위). 먼저 `git merge main`(G6S2 · G6S3 병합분)을 하고 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만).
- 모델 claude-opus-5-5 · medium · 회차 처음.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**(다른 작업자 4명이 함께 돈다). 유료 크레딧 명령(/usage-credits) 금지. sed -i 금지.

먼저 읽기: docs/impl/roles/_common.md · roles/fe.md · roles/be.md, docs/ux/mockups/std-common.html 235 ~ 243줄, e2e/behaviors/p4-g6s6-std-common.spec.ts(2 실패) · p4-g6s6-notify-cand.spec.ts(MD-43 fixme), packages/domain notify.ts candReviewText.

## 고칠 것(시험 먼저 → RED → 고침 → GREEN)
1. 공통표준 소관기관(FE): 소관기관이 없거나 ‘-’이면 흐린 ‘—’로 보이고, 소관기관 필터 · 묶음에서 ‘(소관기관 표기 없음) · n’을 맨 끝에 둔다(목업 243 · 235 ~ 236). 지금 제품은 ‘-’를 그대로 · 기관처럼 다룬다. p4-g6s6-std-common 실패 2건을 통과시킨다(단언 약하게 하지 않음).
2. MD-43 후보 재검토 알림(BE): domain notify.ts candReviewText는 있으나 api · worker가 보내지 않는다. 후보가 재검토 상태가 될 때 목업 문구 · 받는 사람대로 알림을 만든다(기존 알림 저장 · 전달 경로 사용). 받는 사람은 PERMS 역할 · 담당으로 고르고 다른 기관 · 중지 계정은 받지 않음을 통합 시험으로. notify-cand의 MD-43 fixme를 푼다.
3. BH-_shell-077: e2e/behaviors/shell-p3.spec.ts:499 fixme 사유 ‘P4 화면 필요’가 낡았다(p4-204:418이 같은 행을 덮고 통과). 화면이 있으니 fixme를 풀어 통과시키거나, 같은 행 중복이면 시험을 지우고 p4-204 쪽으로 둔다 — 행 태그가 미통과로 남지 않게.
- 계약(packages/*)이 필요하면 고치지 말고 orca orchestration ask.

## 범위(쓰기 허용)
apps/web/src · apps/web/test, apps/api/src · apps/api/test, apps/worker/src · apps/worker/test(알림이 작업기 경로면), e2e/behaviors/p4-g6s6-std-common.spec.ts · p4-g6s6-notify-cand.spec.ts · shell-p3.spec.ts(위 행만).

## 금지
packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push · E2E 직접 DB insert/update. 설정 화면(G6S7) · 홈(G6S8) 파일.

## 검사(G1)
- npm run typecheck · npm run lint · 바뀐 vitest(VITEST_MAX_FORKS=2) · 알림 관련 test:integration 파일 · 위 E2E 파일 하나씩 --workers=1. 바꾼 파일 커버리지 80%. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
항목별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
