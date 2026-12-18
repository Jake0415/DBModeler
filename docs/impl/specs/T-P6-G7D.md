# T-P6-G7D G7 전 묶음(D-198) UX — 영역 만들기 · 정보 창 입력을 세션 끝 뒤 되살림(F-1203 · D-200)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: FE(apps/web) + E2E(e2e). 난이도 L2 · 제품 작업. 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-101. 먼저 `git checkout -B Jake0415/t-p6-g7d main`(`git log --oneline -1`이 0afb8c19 이후). 그다음 `npm run build`(F-1902 TS2883이 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 복구 — 보고에 적음). DB: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Name Jake0415/t-p3-101`(기존 DB 이름 그대로, 필요하면 -Reset -Seed -TestAccounts).
- **공용 패키지(packages/*) · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다** — 필요하면 그 항목은 보고만.
- 근거: 결정 D-200(아래에 요약 — 이 결정이 기준), `docs/impl/followups.md` F-1203 행, 로그인 배너 BH-login-005(`docs/impl/trace/behaviors/login.json`).

## D-200 요약(기준)
1. 영역 만들기 창 · 영역 정보 창이 열린 채 세션 만료(401 세션 끝 → 로그인 화면 이동)가 나면, 이동 직전에 창의 글 칸 값을 `sessionStorage`에 보관한다. 키 = 계정 id + 시스템 id + 창 종류(+ 정보 창이면 영역 id).
2. 다시 로그인해 같은 화면으로 돌아오면 같은 계정 · 같은 시스템일 때만 그 창을 다시 열고 값을 채운다. 토스트 ‘세션이 끝나기 전에 입력하던 내용을 되살렸습니다’. 정보 창은 그 영역이 아직 있고 편집 권한이 있을 때만(아니면 조용히 버림).
3. 되살린 뒤 저장 · 취소 · 다른 계정 로그인 · 24시간 지남이면 지운다. 사용자가 직접 로그아웃하면 보관하지 않는다.
4. 서버 · 계약 · 권한 변경 없음.

## 할 일
- 세션 만료 처리 경로(401 → 로그인 이동, from · expired=1)와 영역 창 컴포넌트를 찾아, 창 쪽에 보관 · 되살림을 붙인다. 다른 창으로 넓히지 않는다(이번 범위는 영역 두 창).
- 시험: web 단위(보관 키 · 같은 계정만 · 24시간 · 저장/취소 뒤 지움 · 직접 로그아웃은 보관 안 함) RED → GREEN. E2E 하나: 영역 만들기 창에 이름 · 설명 입력 → 세션 끊기(API로 그 세션 로그아웃 — 다른 기기 로그아웃 등 기존 시험 도우미, DB 직접 입력 금지) → 다음 요청에서 로그인 화면 + 배너 → 같은 계정 로그인 → 같은 화면 · 창 다시 열림 · 값 그대로 · 토스트. 다른 계정으로 로그인하면 되살리지 않음.

## 제출(G1)
`npm run typecheck` · `npm run lint` · apps/web 바꾼 경로 vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · 새 E2E 파일만 `npx playwright test --project=chromium-db <파일>`(5GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% · RED → GREEN 증거 — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: 바꾼 파일 · 보관 키 형식 · 시험 결과.
