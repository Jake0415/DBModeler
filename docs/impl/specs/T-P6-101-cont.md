# T-P6-101 이어서 — 앞 작업자가 사용 한도로 멈춤(2026-12-17)

- 앞 작업자가 사용 한도로 끊겼다. worktree에 앞 작업자의 커밋 · 커밋 전 변경이 남아 있다. **처음부터 다시 하지 말고** `git log --oneline main..HEAD` · `git status` · `git diff`로 한 일을 확인해 이어서 마친다.
- **원래 지시서의 시작 단계(`git checkout -B ...` · `worktree-env.ps1 -Reset -Seed`)는 다시 하지 않는다** — 브랜치 · 작업 DB · 남은 변경을 그대로 쓴다(브랜치를 main으로 되돌리면 앞 작업이 사라진다). 환경이 깨져 있으면 `worktree-env.ps1`(-Reset 없이)만.
- 회차 · 모델은 원래 지시서 그대로(이어서는 회차로 세지 않는다). 보고에 '이어서 받음 — 앞 작업자가 남긴 것 / 내가 한 것'을 나눠 적는다.

# T-P6-101 계약① 영역 · 시스템 정리 + 30일 보관 만료(공용 패키지)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6). 데이터를 지우는 마이그레이션은 개발 · worktree DB에만 적용한다.

역할: 계약 담당(docs/impl/roles/contract.md) — packages/db(마이그레이션 0047~) · packages/api-client · packages/rules · packages/domain. **공용 패키지를 건드리는 작업은 이것 하나만 돈다.** 설치가 필요하면 contract.md 규칙 3(설치 전 안쪽 접합 떼기)대로.
- worktree t-p3-107. 먼저 `git checkout -B Jake0415/t-p6-101 main`(f3082afd 이후인지 `git log --oneline -3`). 그다음 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`.
- 모델 claude-opus-5-5 · medium · 회차 처음. 난이도 L4(제품 작업).
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
- 동시에 도는 작업: R01 · R03(e2e) · 203(apps/api) · 601 수정 1(scripts) · (곧) 701(infra) · 403(apps/web). 남의 범위 파일은 건드리지 않는다.
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.

## 배경(먼저 읽기)
- 작업 나눔 docs/impl/p6-plan.md(101 → 202 BE → 402 FE로 이어짐 — 이 계약이 그 둘의 기준).
- 결정 docs/impl/decisions/D-094-p3-coverage-fill.md 결정 2 · 4 · 덧붙임 1의 ‘시스템 영역 정리 · 시스템 삭제’ 행. 추적 행: docs/impl/trace/assign.json 251 ~ 292줄 `P6:영역 · 시스템 정리(D-094)`(BH-system 39 + BH-model 3) — 행 문구는 docs/impl/trace 추적표에서 ID로.
- 목업(사양): docs/ux/mockups/system.html(영역 정리 · 시스템 삭제 · 보관 30일) · model.html의 해당 동작 · assets/app.js. 설계: docs/arch/01-backend-architecture-v1.md §13.1(시스템 30일 뒤 영구 삭제) — §13이 앞 절보다 우선.
- 권한: packages/rules PERMS 한 곳(docs/ux/15-rbac.md · 29-rbac-r2.md). 권한표가 바뀌면 `npm run rbac:matrix`를 돌리고 차이를 보고에 붙인다(조정자가 결정 기록).

## 할 것
1. 영역 정리 · 시스템 삭제 · 보관(30일) · 복원 · 영구 삭제의 **계약**: DB 스키마(마이그레이션 — 상태 · 지운 시각 · 만료 시각 · 누가 · 사유), api-client 요청 · 응답 형식, rules(권한 판정 · 상태 전이 · 막는 조건), domain 형식. 목업의 상태 · 문구 · 막는 조건을 그대로.
2. followups: **F-385**(intake.batches.system_code NO ACTION FK가 30일 뒤 영구 삭제를 막음 — 보존 묶음 처리 방식 결정 · 마이그레이션) · **F-903**(만료 시각 주입 — 시험 전용 설정 수단 계약) · **F-1599**(admin_requests_reject_ck 제약 완화) · **F-1608**(영역 이동 체크포인트 종류 before_move). 각 행은 docs/impl/followups.md에서 ID로 읽는다.
3. BE · FE가 쓸 수 있게 계약 문서(형식 · 오류 코드 · 상태 전이표)를 packages 안 주석 · 형식으로 남기고, 202 · 402가 할 일을 보고에 목록으로.
- 영구 삭제 시 스냅샷 보관 여부(F-431)는 사람 확인 항목 — 계약은 ‘보관 정책 설정값’ 자리만 둔다.

## 범위(쓰기 허용)
packages/db(src · migrations · test) · packages/api-client · packages/rules · packages/domain(+ 각 test) · 계약 변경으로 깨지는 apps/* 형식 맞춤(컴파일만 — 동작 구현은 202 · 402 몫). 금지: 목업 · docs/* · e2e.

## 제출(G1)
npm run typecheck · npm run lint · 바꾼 패키지 vitest(`VITEST_MAX_FORKS=2 npx vitest run packages/<바꾼 것>`) · `npm run test:integration`(db 마이그레이션 · 제약) · 마이그레이션 위 · 아래(가능하면) — 통과 · 실패 · 건너뜀 수, RED → GREEN 증거, 권한표 차이(있으면). 끝나면 커밋하고 `worker_done`(고친 위치 · 시험 · 202 · 402 할 일 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식(이모지 + 범위 + 요약) + opus-5-5 medium · 처음.
