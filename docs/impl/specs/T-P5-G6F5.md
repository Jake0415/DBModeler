# T-P5-G6F5 엑셀 일괄 — 좁힌 기준본 + 범위 밖 행 + 빠짐 행이 함께면 순번 충돌로 묶음이 FILE_UNREADABLE(BH-excel-import-052 · F-1271)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: BE(docs/impl/roles/be.md) — apps/worker(· 필요하면 apps/api).
- worktree t-p3-106. 먼저 `git checkout -B Jake0415/t-p5-g6f5 Jake0415/t-p5-952`(952의 052 E2E a705f6e4 포함 — `git log --oneline -3`). 그다음 `$env:SEED_FIXTURES='legacy'; powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree의 배정 이름으로 — 952 보고: 선택 시드 legacy가 필요).
- 모델 claude-opus-5-5 · medium · 회차 처음. 난이도 L2.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
- 동시에 도는 작업: G6F2(e2e, t-p3-101) · G6F3(apps/api · worker 알림, t-p3-104) · G6F4(apps/web, t-p3-105). G6F3과 같은 apps/worker지만 파일이 다르다 — dict-batch 밖은 건드리지 않는다.
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.

## 결함(T-P5-952 보고)
- 좁힌 기준본 + 범위 밖 행 + 범위 안 빠짐 행이 함께 있으면, worker가 범위 밖 행(outRecord, 파일 순번 n)과 빠짐 행(stream.missing() — 범위 밖 행을 세지 않은 순번)에 같은 n을 줘 `insert … on conflict (batch_id, n)`이 실패하고 묶음이 FILE_UNREADABLE ‘파일을 읽을 수 없습니다’로 닫힌다(apps/worker/src/jobs/dict-batch.ts 361 ~ 383줄).
- 재현: 갑 · 을이 든 좁힌 파일에서 을을 지우고 넓은 파일의 병 행을 붙여 올림. 빠짐이 없으면 ready · outOfScope 1로 정상. 기존 통합 시험은 빠짐이 없는 경우만 본다.

## 할 일
1. 통합 시험(apps/worker/test)에 ‘범위 밖 행 + 빠짐 행 함께’ 경우를 더해 RED 확인.
2. 순번이 겹치지 않게 고친다(빠짐 행 · 범위 밖 행의 n 배정 규칙 — 화면 · API가 n을 어떻게 쓰는지(행 순서 · 표시) 확인하고 계약 · behaviors 052 기대와 맞춘다).
3. e2e/behaviors/p4-003-excel-import.spec.ts의 052 시험(952가 추가)을 `--workers=1`로 돌려 통과.

## 범위(쓰기 허용)
apps/worker · apps/worker/test · (필요하면) apps/api. 금지: apps/web · packages/* · 목업 · docs/* · e2e/*(시험이 틀렸다고 보면 근거와 함께 ask) · package.json.

## 제출(G1)
npm run typecheck · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run apps/worker` · 관련 통합 시험(파일 지정) · E2E p4-003-excel-import `--workers=1` — 명령마다 통과 · 실패 · 건너뜀 수. RED → GREEN 증거. 끝나면 커밋하고 `worker_done`(원인 · 고친 위치 · 시험 수 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
