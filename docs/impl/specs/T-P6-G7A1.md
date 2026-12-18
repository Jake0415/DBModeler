# T-P6-G7A1 G7 전 묶음(D-198) 계약 1 — 사전 바뀜 SSE 신호(F-1159) · 완전히 지우기 409 저장 순번(F-1160)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 계약 담당(packages/*) + BE(apps/api · apps/worker) + FE(apps/web). 난이도 L3 · 제품 작업. 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-104. 먼저 `git checkout -B Jake0415/t-p6-g7a1 main`(`git log --oneline -1`이 0afb8c19 이후). 그다음 `npm run build`(F-1902 TS2883이 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 복구 — 보고에 적음). DB: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Name Jake0415/t-p3-104`(필요하면 -Reset -Seed -TestAccounts).
- **이 작업만 packages/*를 바꾼다**(지금 다른 packages 작업 없음). 계약은 더하기만(기존 칸 · 값 의미를 바꾸지 않는다). 생성물은 `npm run api:export` · `npm run api:generate`로만. 목업 · docs/impl은 바꾸지 않는다.
- 근거: `docs/impl/decisions/D-198-p6-g6-deferred-large.md` 표, `docs/impl/followups.md`의 F-1159 · F-1160 행. 처리 시점 'G7 전'.

## 항목
### 1. F-1159 — 사전 바뀜 SSE 신호(높음)
- 문제: 다른 사람이 용어 삭제를 승인해도, 그 결재를 볼 수 없는 모델러의 열린 모델 화면은 ‘연결 끊김’ 표시가 갱신되지 않는다(확정 신청 때 서버가 다시 검사하므로 잘못 저장되지는 않음).
- 고침: SSE `changed`에 식별자 없는 `'dict'` 신호를 더한다(계약 조각 — 사건 종류 열거에 값 추가). 용어 · 도메인 · 코드가 확정(승인 · 삭제)되는 커밋 뒤 api/worker가 보낸다. 받는 사람 범위는 지금 `changed` 신호와 같은 규칙(권한 · 테넌트 경계를 넓히지 않는다 — 내용 없이 종류만).
- web: 열린 모델 화면이 `'dict'`를 받으면 표준 연결 상태(연결 끊김 표시)를 다시 읽는다(디바운스, 다른 화면 상태 · 편집 중 입력을 건드리지 않음). 목업의 ‘연결 끊김’ 표시 규칙 그대로.
- 시험: 계약 시험(열거 값) · API 통합(승인 커밋 뒤 SSE에 dict, 다른 테넌트 · 권한 없는 사람은 못 받음) · web 단위(받으면 다시 읽기 1회) · E2E 하나(모델러 A 화면 열림 → 관리자 B가 용어 삭제 승인 → A 화면 연결 끊김 표시, 새로 고침 없이).
### 2. F-1160 — 완전히 지우기 409에 저장 순번(높음 · 이중 확인 UX)
- 문제: `apps/web/src/.../WorkPanel.tsx:115` 완전히 지우기가 409로 최신 묶음을 보여 준 뒤, 문서가 중간 상태로 바뀌기만 해도 확인이 풀린다(서버가 키 불일치를 다시 거절하므로 잘못 지우지는 않음).
- 고침: 409 detail에 저장 순번(`seq`)을 더한다(계약 — 선택 칸 추가). web은 409에서 받은 seq를 확인 기준으로 잡고, 그 뒤 들어온 상태가 같은 seq면 확인을 유지, 더 새 seq면 최신 묶음으로 다시 보이고 다시 확인받는다.
- 시험: 계약 · API 통합(409 detail.seq) · web 단위(중간 상태에선 확인 유지, 새 seq에선 다시 확인) RED → GREEN.

## 제출(G1)
`npm run typecheck` · `npm run lint` · 바꾼 패키지 · 앱 vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · `npm run test:integration` 중 바꾼 API 관련 파일 하나씩 · 새 E2E 파일만 `npx playwright test --project=chromium-db <파일>`(5GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% · RED → GREEN 증거 — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: 항목별 표(원인 file:line · 계약 변경 · 고침 · 시험 · 결과) · 권한 영향(받는 사람 범위).
