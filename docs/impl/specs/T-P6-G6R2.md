# T-P6-G6R2 G6(P6) 1회차 남은 E2E 실패 고침 — 세션 끊김 3 · 모델 화면 시간 초과 4 · S-18 진행 띠 · 시스템 사용 중지 제약

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: BE(apps/api) + FE(apps/web) + E2E(e2e). 난이도 L2 · 제품 작업(G6 1회차 실패 고침). 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-102. 먼저 `git checkout -B Jake0415/t-p6-g6r2 main`(`git log --oneline -1`이 0afb8c19 이후 — T-P6-G6R1 병합 포함). 그다음 이 worktree에서 `npm run build` — 알려진 환경 문제(F-1902: TS2883)가 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 복구해도 된다(보고에 적음). DB: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Name Jake0415/t-p3-102`(기존 DB 이름 그대로, 필요하면 -Reset -Seed -TestAccounts).
- **공용 패키지(packages/*) · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다** — 필요하면 그 항목은 보고만.
- 근거: G6 1회차(HEAD 1f4f0ab3) E2E를 나눠 돌린 결과(D-199). 메모리 붕괴 구간 · 작업 프로세스 비정상 종료는 이미 뺐다. 아래는 정상 구간에서 난 실패다.

## 0. 먼저 재현(파일 하나씩, `npm run e2e:db:reset -- --snapshot` 뒤 `npx playwright test --project=chromium-db <파일>`)
- 아래 7파일을 하나씩 돌려 지금 main(T-P6-G6R1 포함)에서 아직 실패하는지 본다. G6R1이 모델 처음 물리 기준 보류(`usePhysSync`)를 고쳤으므로 B(p5-106 · privacy-904)는 이미 통과할 수 있다.
- 단독으로 통과하는 항목은 **묶어 돌릴 때만 나는지**(앞 파일의 상태 · 세션이 남는지)를 A처럼 따져 본다. 단독 통과 + 원인 없음이면 그 항목은 ‘재현 안 됨’으로 보고한다(고치지 않는다).

## 항목
### A. 세션 끊김(SESSION_REVOKED 401) — 시험 사이 간섭 의심
1. `e2e/behaviors/p4-307-expiry.spec.ts:75` 사용 기한 만료 작업 — `SSE bye` toEqual 불일치(Expected −2 / Received +3 — bye 사건 목록이 다름).
2. `e2e/behaviors/p4-g6s5-confirm.spec.ts:70` [N-02] — `town2 수정 실패 401 SESSION_REVOKED`(이 기기의 세션이 로그아웃됐습니다).
3. `e2e/rbac/p4-matrix.spec.ts:98` tda2 4칸 — `admin.confirm POST /api/v1/admin-requests/:id/confirm → 401 SESSION_REVOKED`(기대 403 거부).
- G6 실행에서 p4-307-expiry(만료 작업 · 세션 일괄 끊기) 뒤에 같은 시험 계정(town2 · tda2 등)을 쓰는 파일이 401을 받았다고 본다. **확인 순서**: 각 파일 단독 → p4-307-expiry 다음에 2 · 3을 이어 돌리기(`npx playwright test --project=chromium-db <p4-307> <p4-g6s5> <p4-matrix>` — workers 1이라 순서대로).
- 원인이 시험 간 상태(만료 작업이 다른 계정 세션까지 끊음 · 사용 기한을 되돌리지 않음 · 저장된 로그인 상태(storageState) 재사용)면 **시험이 자기가 바꾼 상태를 되돌리게**(afterAll · 전용 계정) 고친다. 만료 작업이 대상 아닌 계정 세션까지 끊는다면 src 결함 — 사양(`docs/ux/15-rbac.md` · `29-rbac-r2.md` · BH 행)으로 판단해 RED → GREEN.
- 1의 bye 불일치는 받은 사건 목록을 그대로 보고에 적고(무엇이 더 · 덜 왔는지), 사양 기준으로 시험 · src 중 틀린 쪽을 고친다.
### B. 모델 화면 시간 초과(T-P6-G6R1 보류 고침으로 풀렸을 수 있음)
4. `e2e/behaviors/p5-106-model.spec.ts:149` [BH-model-195] 관계 도구 ‘M:N’ — 120초 초과.
5. `e2e/behaviors/privacy-904.spec.ts:80` [BH-model-165] 자동완성 개인정보 용어 — 30초 초과 · `:120` [LG-R10] `#pn-check` 안 보임 · `:149` [BH-model-325] 표준 예외 창 — 30초 초과.
- 0에서 여전히 실패하면 어디서 멈추는지(trace · 스크린샷)를 보고 원인(file:line) · 고침. 목업이 기준.
### C. S-18 진행 띠
6. `e2e/scenarios/s18-first-standardize.spec.ts:822` [S-18] 판정 — ③ ‘모델 화면 진행 띠 보임(BH-model-472 — 02-flows 431줄 모델 · 표준 맞추기 · 용어 자동분석 위에 같은 진행 띠 · 가져오기 직후 연 같은 화면)’ Expected visible. 판정 목록 diff −1 / +3.
- 판정 목록에서 무엇이 늘고 줄었는지 보고하고, 진행 띠가 안 보이는 원인(가져오기 직후 같은 화면 · 작업 상태 구독)을 찾아 고친다. 목업 · `docs/ux/02-flows.md:431` 기준.
### D. 시스템 사용 중지 — DB 제약 위반
7. `e2e/behaviors/p4-105-settings-sys-perms.spec.ts:91` [BH-settings-045][BH-settings-072] — `new row for relation "areas" violates check constraint "areas_off_ck"`.
- 제약 정의(마이그레이션의 `areas_off_ck`)와 사용 중지 · 다시 쓰기 경로(서비스의 areas 갱신)를 대조해 어느 쪽이 맞는지 판단한다. P6에서 들어온 변경(T-P6-405 lifeState · purgeDate 등, `git log --oneline 8a792a24..main -- apps/api/src/catalog packages/db/migrations`)이 깨뜨렸을 가능성이 크다. **마이그레이션(packages/db)을 바꿔야 하면 고치지 말고 보고**(계약 담당 범위) — apps/api 쪽에서 제약을 지키게 고칠 수 있으면 RED(통합 시험) → GREEN.

## 제출(G1)
`npm run typecheck` · `npm run lint` · 바꾼 범위 vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · API를 바꿨으면 관련 통합 파일 하나씩 · E2E는 위 7파일 하나씩 + A의 이어 돌리기 한 번(5GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: **항목별 표(1 ~ 7 — 재현 여부(단독 · 이어 돌리기) · 원인 file:line · 깨뜨린 커밋 · 고침 · 시험 · 결과)** · RED → GREEN 증거 · 보고만 한 항목.
