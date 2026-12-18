# T-P6-G7D 수정 2 — 재리뷰 1 높음 1(인쇄 화면 복귀 때 다른 계정 초안이 남음 · D-200)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: FE(apps/web) + E2E. 모델 claude-opus-5-5 · medium · **수정 2**. worktree t-p3-101, 브랜치 Jake0415/t-p6-g7d(지금 HEAD 52c01015에서 이어서 — 새로 checkout -B 하지 않는다). DB · 포트는 그대로.
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G7D.md · 수정 1 D:/project/DBModeler/docs/impl/specs/T-P6-G7D-fix1.md · 결정 D:/project/DBModeler/docs/impl/decisions/D-200-f1203-area-draft.md. 재리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7drr1.txt
- **공용 패키지 · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다.**

## 막는 지적(고친다 — RED 시험 먼저)
1. **TP6G7D-RR1-01 높음(수정 1 회귀)** `LoginPage.tsx:168` · `App.tsx:180` — 수정 1이 다른 계정 키 지우기를 useMe(SessionGate 안)로 옮겨, `/login?from=%2Fprint%2Ferd%2F...`처럼 SessionGate 밖 화면(ERD 인쇄)으로 복귀하면 이전 계정 초안 키가 남는다(비밀번호 · SSO 모두).
   - 고침: 로그인 완료 흐름(비밀번호 · SSO 공통)에서 **복귀 화면을 열기 전에** 로그인한 계정을 확인하고 다른 계정의 보관 키를 지운다 — 또는 지우기를 SessionGate 밖 경로도 거치는 공통 지점(예: 앱 최상위의 나 확인)으로 둔다. useMe 쪽 지우기는 그대로 두어도 된다(두 번 지워도 무해).
   - 시험: 다른 계정 초안이 있는 상태에서 인쇄 경로로 복귀하는 로그인(비밀번호 · SSO 각각 단위, E2E 하나) 뒤 이전 계정 키 없음. 같은 계정이면 키 유지.
- 그 밖의 새 지적은 만들지 않는다. 바꾼 범위 밖은 고치지 않는다.

## 제출(수정 회차 G1 — 실패했던 시험 + 고친 범위)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/area-draft.test.ts <새 · 바꾼 시험>` · E2E `e2e/behaviors/system-area-draft.spec.ts`(5GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% · RED → GREEN 증거(커밋 해시 · 실패 메시지). 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. 커밋 메시지: 이모지 + 범위 + 요약 + ‘opus-5-5 medium 수정 2’.
끝나면 worker_done(요약 · 커밋 · 명령 결과).
