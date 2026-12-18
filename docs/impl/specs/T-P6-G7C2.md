# T-P6-G7C2 G7 전 묶음(D-198) 사전 2 — 최종 승인 확인 ~ 커밋 틈(F-1131) · 표준 가져오기 E2E 도우미 정리(F-1763)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: BE(apps/api) + E2E(e2e). 난이도 L2 · 제품 작업. 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-106. 먼저 `git checkout -B Jake0415/t-p6-g7c2 main`(`git log --oneline -1`이 0afb8c19 이후). 그다음 `npm run build`(F-1902 TS2883이 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 복구 — 보고에 적음). DB: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Name Jake0415/t-p3-106`(필요하면 -Reset -Seed -TestAccounts).
- **공용 패키지(packages/*) · 마이그레이션 · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다**(지금 packages는 T-P6-G7A1이 쓰는 중) — 필요하면 그 항목은 보고만.
- 근거: `docs/impl/decisions/D-198-p6-g6-deferred-large.md` 표, `docs/impl/followups.md`의 F-1131 · F-1763 행. 처리 시점 'G7 전'.

## 항목
### 1. F-1131 — 최종 승인: 상태 확인과 커밋 사이 틈(높음)
- 문제 ①(TP3114-03): 최종 승인이 선행 문서 상태를 확인한 뒤 커밋하기까지 수 ms 사이에 다른 요청이 그 문서를 보류로 바꾸면 승인이 통과한다(지금은 다시 검증으로 복구됨). ②(R1-01): 선행 문서가 65,533건을 넘으면 PG 매개변수 한도(65535)에 걸린다(D-108의 3만 행 밖).
- 고침: ① 확인 단계에서 대상 문서 행을 `FOR SHARE`(또는 같은 효과의 잠금)로 읽어 커밋까지 상태가 바뀌지 않게 한다. 잠금 순서를 다른 경로(보류 · 반려 · 저장)와 맞춰 교착이 없는지 검토하고 근거(경로별 잠금 순서 표)를 보고에 적는다. ② 선행 문서 id 목록을 매개변수 여러 개 대신 배열 하나(`= ANY($1::uuid[])`)나 나눠 처리로 바꾼다.
- 시험: 통합 — ① 동시성 시험(두 연결: 승인 확인 뒤 커밋 전에 다른 연결이 보류 시도 → 하나는 기다리거나 거절, 둘 다 통과하지 않음 · 교착 없음, 시간 제한 안에 끝남) ② 선행 문서 7만 건(빠르게 만드는 도우미 — 시험 DB에서만, E2E가 아닌 통합 시험이므로 직접 입력 허용) 승인 성공. RED → GREEN.
### 2. F-1763 — `e2e/.../std-import-g6b14-a` BH-061 · 068 도우미(높음 · 관문 실패)
- 문제: 전체 실행에서 BH-061 · 068이 워커 시작 시간 초과로 실패하고 단독 실행은 통과. D-198: 도우미 `makeEntityTerm`이 앞 시험이 남긴 바구니 행을 정리하지 않아 쌓인다.
- 고침: 도우미가 자기가 만든 바구니 행 · 작업을 시험 끝(afterEach · afterAll)에 API로 정리하거나, 시작 전에 자기 계정 바구니를 비운다(E2E에서 DB 직접 입력 · 삭제 금지 — API로만). 단언은 약하게 하지 않는다.
- 확인: 그 파일 단독 + 그 파일을 두 번 이어 돌리기(`--repeat-each=2`)로 쌓임이 없는지.

## 제출(G1)
`npm run typecheck` · `npm run lint` · 바꾼 앱 vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · 바꾼 API 관련 통합 파일 하나씩 · E2E는 std-import-g6b14-a 파일만(5GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% · RED → GREEN 증거 — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: 항목별 표(원인 file:line · 고침 · 잠금 순서 근거 · 시험 · 결과).
