# T-P6-G6R1 G6(P6) 1회차 실패 고침 — 통합 2(시험 낡음) · collab 묶음 가져오기 시간 초과 판정 · 모델 속성 E2E 7(BH-model-262 ~ 281) · 브라우저 붕괴 원인

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.
> **이번 작업 추가 규칙: 관문 E2E가 main 체크아웃에서 나눠 돌고 있다(neodb_gate · main 포트). main 체크아웃 · neodb_gate DB · main 포트의 서버를 건드리지 않는다. 통합 · E2E 시작 직전 여유 메모리 7GB 이상일 때만(5GB가 아니라 7GB).**

역할: BE(apps/api · apps/collab 시험) + FE(apps/web) + E2E(e2e). 난이도 L2 · 제품 작업(G6 1회차 실패 고침). 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-101. 먼저 `git checkout -B Jake0415/t-p6-g6r1 main`(`git log --oneline -1`이 1f4f0ab3 이후). 그다음 이 worktree에서 `npm run build` — 알려진 환경 문제(F-1902: TS2883)가 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 복구해도 된다(보고에 적음). DB: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Name Jake0415/t-p3-101`(기존 DB 이름 그대로, 필요하면 -Reset -Seed -TestAccounts).
- **공용 패키지(packages/*) · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다** — 필요하면 그 항목은 보고만.

## 항목
### A. 통합 — 시험이 바뀐 계약 · 서명을 못 따라감(조정자 조사, src는 계약대로)
1. `apps/api/test/integration/model-work.test.ts:341` [BH-system-019] — `CONDITIONAL`에 `lifeState` · `purgeDate`가 없다(계약 catalog Area의 선택 칸 — areasGet에만 실음, T-P6-405 1ede06cc · src `apps/api/src/catalog/catalog.service.ts:77-78 · 440`). 목록 응답엔 없는 것이 맞다 → 시험의 조건부 칸 목록에 두 칸을 넣고 이유 주석.
2. `apps/api/test/integration/p4-206-audit-period.test.ts:69` — `svc.exportCsv(ADMIN, q, MARK, null, NOW)`가 T-P6-201(1174d47f · d219b7c5)에서 생긴 `part` 인자 자리를 놓쳐 Date가 part로 들어가 anchorBad. controller(`apps/api/src/audit/audit-log.controller.ts:58`) 순서대로 `exportCsv(ADMIN, q, MARK, null, null, NOW)`. 같은 파일의 다른 exportCsv 호출도 확인.
- 조사가 틀렸으면(src가 계약과 다름) 근거를 대고 src를 RED → GREEN.
### B. 통합 — `apps/collab/test/integration/batch.import.test.ts:192` [F-1672][TP6302-02] waitFor 10초 시간 초과(‘보기 고침 저장’)
- 그 파일만 두 번 돌린다(7GB 이상). 두 번 다 통과면 불안정 — 원인 추정(대기 조건 · 저장 디바운스 등)을 보고하고, 시험이 고정 시간에 기대는 부분이 보이면 조건 대기로 바꾼다(단언 약하게 하지 않는다). 재현되면 원인 · RED → GREEN.
### C. E2E — `e2e/behaviors/model-g6b04.spec.ts` 7건이 G6 세 번 실행 모두 실패(메모리와 무관하게 재현)
- :986 [BH-model-262] 도메인 바꾸기 토스트 ‘‘고객번호’ 도메인을 사업자등록번호C10(으)로 바꿨습니다 · 타입 … · 자식 FK 1개도 같이’ 없음
- :1028 [BH-model-265] 행 두 번 클릭 → combobox ‘속성 이름’ 안 보임
- :1187 · :1278 [BH-model-279/276] 표준 외 타입 고르기 토스트 ‘‘고객명’ 타입을 XML(XML 문서)로 골랐습니다 — …’ 없음
- :1294 [BH-model-281] 화면 읽기 ‘길이 30 · NVARCHAR2(30)’ 없음 · :1315 범위 경고 토스트 ‘DBMS 상한 4000(으)로 줄임’ 없음 · :1330 배지 ‘표준 외 타입 · TZ’ 없음
- P5 G6에선 통과(8a792a24 T-P5-G6F4 뒤). **P6에서 들어온 어느 변경이 깨뜨렸는지 찾는다**(`git log --oneline 8a792a24..main -- apps/web/src/pages/model` 등, 필요하면 앞 단계 하나만 그 파일 단독 실행으로 확인 — 임시 worktree 금지, 이 worktree에서 checkout도 하지 말고 코드 읽기 · 로그로). 목업(`docs/ux/mockups` · `assets/app.js`)이 기준 — 화면이 틀렸으면 src를, 시험이 목업과 다르면 시험을 근거와 함께 고친다. 그 파일만 단독 실행으로 GREEN.
### D. E2E 붕괴 원인(조사 · 보고, 가능하면 고침)
- G6 세 번 모두 chromium-db 묶음 시작 약 55분 뒤 model-g6b04 실패 직후(→ g6b05 · model-p3cov:972 `browserContext.newPage: Target crashed`) 브라우저가 죽고 Playwright 작업 프로세스가 0xC0000142로 끝났다(그 순간 시스템 메모리 급감). C를 고친 뒤 `model-g6b04.spec.ts` · `model-g6b05.spec.ts` 단독 실행 동안 여유 메모리 · chrome 프로세스 수를 1분마다 재서(스크래치 로그) 메모리가 계속 느는 화면(무한 렌더 · 구독 누수 등)이 있는지 보고한다. 있으면 원인 file:line, 작으면 고침(RED는 단위 시험으로).

## 제출(G1)
`npm run typecheck` · `npm run lint` · 바꾼 범위 vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · 통합 위 3파일 하나씩 · E2E는 바꾼 파일 + model-g6b04 · g6b05 하나씩(7GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: **항목별 표(A1 · A2 · B · C 7건 · D — 원인 file:line · 깨뜨린 커밋 · 고침 · 시험 · 커밋)** · RED 증거 · 지시 위반 자진 보고. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음 · G6 1회차 고침.
