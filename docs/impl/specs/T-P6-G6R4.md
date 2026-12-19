# T-P6-G6R4 G6(P6) 2회차 실패 고침 — 통합 1(엑셀 코드값 범위 판정) · 모델 E2E 1(BH-model-347) · E2E 붕괴 원인(model-g6b06 화면 누적)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 7GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 7GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다. 유료 크레딧 명령(/usage-credits) 금지 · 임시 git worktree 만들기 금지 · main 체크아웃 · neodb_gate DB · main 포트의 서버를 건드리지 않는다.

역할: BE(apps/api · apps/worker 시험 · 소스) + E2E(e2e). 난이도 L2 · 제품 작업(G6 2회차 실패 고침). 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-103. 먼저 `git checkout -B Jake0415/t-p6-g6r4 main`(`git log --oneline -1`이 25343c46 이후). 그다음 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1` · 이 worktree에서 `npm run build` — 알려진 환경 문제(F-1902: TS2883)가 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 되돌리고 보고한다.
- **공용 패키지(packages/*) · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다** — 필요하면 그 항목은 보고만.
- 근거: G6 2회차(main 25343c46, 실행 폴더 `.trace/runs/2026-12-19T02-10-59-694Z`) — 단위 13678 통과 · 통합 2431 중 1 실패 · E2E 940 통과 · 진짜 실패 1 · 13:05(KST) 붕괴 140 · 못 돎 1666.

## 항목
### A. 통합 — `apps/api/test/integration/p4-002-dict-baseline.test.ts:157` [BH-excel-import-052][TP4002-01]
- 3행(항목 ID 없는 새 행, 그룹 ‘밖코드’ 값 Z)이 `st: 'err'`인 것은 맞지만 `{ rule: 'P-CHARS', bad: 'grp' }`가 아니다(다른 규칙 · 칸).
- 조정자 추정: T-P6-G7C1(bbe621a7 · F-1205 — 규격(도메인) 없는 코드는 코드값 변경을 막음 · `CODE_NO_SPEC_WHY` · `codeHasSpec` · `domainRefOf`)이 먼저 걸린다. 시험 자료의 코드 ‘밖코드’(C-SCB)는 도메인이 없다.
- 할 일: 실제 rule · bad · why를 찍어 원인을 확정한다. ① G7C1 동작이 사양대로면(규격 없는 코드는 값 추가도 막는 것이 F-1205 의도) 시험이 보려던 것(범위 밖 행이 덮는 막힌 기존 값이 범위 안 새 행의 그룹 오류로 남는다 · worker 판정 = API 계획)을 그대로 확인할 수 있게 **시험 자료를 고친다**(예: C-SCB에 규격 연결) — 단언을 약하게 하지 않는다. ② 두 규칙이 겹칠 때 판정 순서가 사양과 다르면 src를 RED → GREEN. 어느 쪽인지 근거(사양 · BH 줄 · 커밋)를 보고.
- `apps/worker` · `apps/api`의 같은 판정을 쓰는 다른 통합 시험도 이 파일과 같이 돌려 본다(p4-002 · p5-002 엑셀 관련 하나씩).

### B. E2E — `e2e/behaviors/model-g6b05.spec.ts:658` [BH-model-347]
- ‘막음을 모두 풀었을 때’ — `#pn-check #ck-go`가 `btn primary disabled`(aria-disabled true) 그대로, 5초 대기 실패(04:00:58Z, 붕괴 4분 전 · 메모리 6.6GB 이상이던 구간).
- 1회차에서는 이 시험이 붕괴 구간에 걸려 판정하지 못했다. 그 파일 단독으로(7GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) 두 번 돌려 재현 여부를 본다. 재현되면 원인(제품 · 시험 준비 — 예: P6에서 들어온 검증 규칙이 남은 막음을 하나 더 만듦)을 찾아 RED → GREEN. 깨뜨린 커밋을 찾는다(`git log --oneline -- apps/web/src/pages/model` · 관련 api).

### C. E2E 붕괴 원인 — `e2e/behaviors/model-g6b06.spec.ts`
- G6 1회차 · 2회차 모두 chromium-db 시작 약 1시간 뒤 model-g6b05 → model-g6b06 구간에서 `browserContext.newPage: Target crashed`(2회차 04:05:01Z model-g6b06:1412) → Playwright 작업 프로세스 0xC0000142 → 남은 131파일 1666건 못 돎. 그 순간 headless 크롬 16개 · 6.1GB.
- T-P6-G6R1 D가 model-g6b05 · model-p3cov를 시험마다 닫게 고쳤다. **model-g6b06은 `extra` 화면을 `afterAll`(36 ~ 39줄)에서만 닫는다** — 시험마다 연 컨텍스트가 파일 끝까지 쌓인다.
- 할 일: 시험마다 연 추가 컨텍스트를 그 시험 끝(afterEach 또는 시험 안 finally)에 닫는다. 공유 `page`는 그대로 두어도 된다. 다른 e2e 파일에 같은 누적 패턴(파일 수준 배열에 모았다가 afterAll에서 닫기 · 시험마다 `browser.newContext`/`openAs` 후 안 닫기)이 있는지 찾아 같이 고친다 — 고친 파일 목록 보고.
- 확인: 고친 뒤 model-g6b05 → model-g6b06을 **한 Playwright 실행으로 이어서**(`npx playwright test --project=chromium-db e2e/behaviors/model-g6b05.spec.ts e2e/behaviors/model-g6b06.spec.ts`) 돌리고, 도중 크롬 프로세스 수 · 메모리 최고값을 재서 보고(1분 간격 `Get-Process chrome-headless-shell` 개수 · WorkingSet 합). 고치기 전 같은 측정 1회도 있으면 좋다(7GB 이상일 때만).

## 제출(G1)
`npm run typecheck` · `npm run lint` · 바꾼 범위 vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · 통합은 A의 파일 하나씩 · E2E는 바꾼 파일 + model-g6b05 하나씩(7GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 소스 파일 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: **항목별 표(A · B · C — 원인 file:line · 깨뜨린 커밋 · 고침 · 시험 · 커밋)** · RED 증거 · C 측정값(크롬 수 · 메모리 최고) · 지시 위반 자진 보고. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음 · G6 2회차 고침.
