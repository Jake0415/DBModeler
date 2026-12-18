# T-P6-G6R1 수정 1 — 리뷰 1 높음 1(TP6G6R1-01 처음 물리 기준 늦은 저장 뒤 편집 보류가 안 풀림) + 관문 새 실패 4(model-g6b03:1508 · model-g6f01:193 · 208 · 244)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: FE(apps/web) + E2E(e2e). 제품 작업 · 모델 claude-opus-5-5 · medium · **수정 1**. worktree t-p3-101 · 브랜치 Jake0415/t-p6-g6r1(4c5b09f7 위에 이어서).
- 기준: 리뷰 결과 전문 `C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g6r1.txt`(필요한 절만 읽음) · D-183 §6 결정 3(`D:/project/DBModeler/docs/impl/decisions/D-183-r06-import-once-scope.md`) · 목업 `docs/ux/mockups/model.html` 2924 근처.

## 할 것
1. **TP6G6R1-01(높음, src)** `apps/web/src/pages/model/phys/usePhysSync.ts:140` — work=null 작업본을 처음 열 때 물리 기준 요청이 기한을 넘겼지만 서버 저장은 끝난 경우, [다시 불러오기]가 계속 `expectHash: null`로 보내 409 basis_changed → 화면을 다시 열어야만 편집 가능. 고침: 기한 초과 뒤 보류는 유지하되, [다시 불러오기]가 그 버전에 이미 저장된 기준을 먼저 확인(GET phys-basis)해 지금 문서와 맞으면 보류를 푼다 · 없을 때만 새 요청. (가능하면 공동 편집 문서로 도착한 기준도 보류 해제에 쓴다 — 크면 보고만.) **RED → GREEN 단위 시험**(시험 이름에 `TP6G6R1-01`): 첫 응답이 기한을 넘기고 서버 저장은 끝난 경우 → [다시 불러오기] 한 번으로 보류가 풀리고 첫 편집이 저장됨.
2. **관문 새 실패 — 같은 처음 보류 원인(리뷰 2절)**: `e2e/behaviors/model-g6b03.spec.ts:1508`[BH-model-211] 메모 0개 · `e2e/behaviors/model-g6f01.spec.ts:193 · 208 · 244`[BH-model-208/209/210/187] `#relmenu` 안 보임. 준비 단계에서 모델을 다시 열고 `GET phys-basis`로 기준이 잡혔는지 확인한 뒤 시작하도록(또는 1번 고침으로 자연히 풀리면 그대로) — 단언 약하게 하지 않음. 두 파일 단독 실행으로 GREEN(7GB 이상).
3. 4c5b09f7의 model-g6b04 mkModel 미리 기준 잡기는 유지해도 된다(속성 시험 준비). 단 1번 경로(처음 열기)는 1번 단위 시험이 지킨다.

## 제출(G1)
typecheck · lint · `VITEST_MAX_FORKS=2 npx vitest run apps/web/src/pages/model/phys`(바꾼 범위) · E2E model-g6b03 · model-g6f01 · model-g6b04 하나씩(7GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 src 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`(RED 증거 · 항목 표 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1 · 리뷰 1 높음 1.
