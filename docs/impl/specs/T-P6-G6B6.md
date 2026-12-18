# T-P6-G6B6 G6 전 보강 — DDL 동기화 서명이 같은 속성 id의 기본값을 섞음(F-1137 · D-197)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 계약(packages/rules — 이 작업 동안 packages를 바꾸는 작업은 이것 하나) + BE(apps/worker). 난이도 L1 · 제품 작업(G6 전 보강). 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-107. 먼저 `git checkout -B Jake0415/t-p6-g6b6 main`(`git log --oneline -1`이 23193430 이후인지). packages를 바꾼 뒤 이 worktree에서 `npm run build` — F-1902(TS2883)가 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 복구해도 된다(보고에 적음). DB가 필요하면 `scripts/worktree-env.ps1 -Name Jake0415/t-p6-404`.
- 기준: 결정 D:/project/DBModeler/docs/impl/decisions/D-197-p6-g6-deferred-items.md, 후속 F-1137 행(`grep -a "^| F-1137 " docs/impl/followups.md`), G6B3 작업자 분석: packages/rules/src/model-check.ts syncSig(:259)가 m.extra.attrs[a.id].def만 읽는다 — packages/rules ddl.ts:374 defOf처럼 `a.defaultValue ?? extra def`를 쓴다. apps/worker/src/outputs/generators.ts(≈219) 변경 이력도 extra.attrs를 속성 id 키로 읽으므로 같은 손질에서 본다(같은 속성 id가 두 엔터티에 있을 때 섞이지 않게).

## 할 것 — RED → GREEN
1. 단위 시험(시험 이름에 F-1137): 두 엔터티에 같은 속성 id가 있고 기본값이 다를 때 syncSig가 각 엔터티의 기본값을 쓰는지, a.defaultValue가 있으면 그것을 먼저 쓰는지. 시험 먼저 커밋 → 실패 확인 → 고침.
2. generators.ts 변경 이력도 같은 문제가 있으면 같은 방식으로 시험 → 고침. 없으면 근거 file:line.
3. 서명이 바뀌어 기존 작업본에 차이가 한 번 보일 수 있는지 확인해 보고(위험 설명).

## 제출(G1)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/worker` · 바꾼 파일 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀. 커밋 후 `worker_done`(RED 증거 · 시험 수 · 위험 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음 · G6 보강.
