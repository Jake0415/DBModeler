# T-P6-G6B7 G6 전 보강 — 자릿수 구분자 정책 되돌림 이름 변경 판정(F-1140) · 테이블 정의서 기본값 섞임(F-1907) — D-197

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 계약(packages/rules — 이 작업 동안 packages를 바꾸는 작업은 이것 하나) + BE(apps/worker). 난이도 L1 · 제품 작업(G6 전 보강). 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-107. **G6B6 브랜치 위에서 이어서**: `git checkout -B Jake0415/t-p6-g6b7 Jake0415/t-p6-g6b6`(`git log --oneline -1`이 3384efb7). 병합은 G6B6과 함께 리뷰 · 병합한다. packages를 바꾼 뒤 이 worktree에서 `npm run build` — F-1902(TS2883)가 나면 접합을 시험 동안만 떼었다 복구(보고).
- 기준: D:/project/DBModeler/docs/impl/decisions/D-197-p6-g6-deferred-items.md, 후속 F-1140 · F-1907 행(`grep -a "^| F-1140 \|^| F-1907 " docs/impl/followups.md`).

## 할 것 — 항목마다 RED → GREEN(시험 이름에 F-번호)
1. **F-1140** packages/rules/src/dict-batch.ts rowDomainName(≈58): 쉼표로 만든 이름만 그대로 두고 '_'로 만든 기존 이름(예: 금액N15_2)은 쉼표 정책으로 되돌리면 새 이름(금액N15,2)과 달라 이름 변경으로 판정된다. 기존 이름이 허용 구분자(',' · '_') 중 하나로 만든 이름과 같으면 그대로 둔다. 단위 시험: '_' 정책 → 되돌림 → 다시 검증해도 이름 변경 아님, 실제로 다른 이름이면 여전히 변경.
2. **F-1907** apps/worker/src/outputs/table-def.ts(≈80): 기본값 열이 extra.attrs[a.id].def만 읽는다 → G6B6의 xVal처럼 a.defaultValue ?? extra def. 시험: 같은 속성 id가 두 엔터티에 있고 기본값이 다를 때 각 엔터티 기본값.
3. 같은 'extra.attrs[a.id]' 읽기가 apps/worker · packages/rules에 더 있는지 grep으로 확인해 목록만 보고(고치지 않음 — 있으면 file:line).

## 제출(G1)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/worker` · 바꾼 파일 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀. 커밋 후 `worker_done`(RED 증거 · 시험 수 · 3번 목록 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음 · G6 보강.
