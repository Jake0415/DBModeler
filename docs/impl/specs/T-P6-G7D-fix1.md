# T-P6-G7D 수정 1 — 리뷰 1 치명 1 · 높음 3(영역 창 입력 되살림 · D-200)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: FE(apps/web) + E2E. 모델 claude-opus-5-5 · medium · **수정 1**. worktree t-p3-101, 브랜치 Jake0415/t-p6-g7d(지금 HEAD 25700569에서 이어서 — 새로 checkout -B 하지 않는다). DB · 포트는 그대로.
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G7D.md · 결정 D:/project/DBModeler/docs/impl/decisions/D-200-f1203-area-draft.md. 리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7d.txt
- **공용 패키지 · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다.** 서버(apps/api)를 바꿔야 하면 보고만.

## 막는 지적(고친다 — 지적마다 RED 시험 먼저)
1. **TP6G7D-01 치명** `SystemPage.tsx:311` — 정보 창이 이름만 고쳤어도 설명 · 담당자까지 보관하고, 되살릴 때 옛 값 + 최신 rev(If-Match)로 저장해 다른 사람이 그 사이 바꾼 설명 · 담당자를 덮어쓴다.
   - 고침: 보관 때 **사용자가 실제로 바꾼 칸만**(창을 연 때 값과 다른 칸 + 그때의 기준 값) 담는다. 되살릴 때 나머지 칸은 최신 서버 값으로 채운다. 바꾼 칸이 그 사이 서버에서도 바뀌었으면(보관한 기준 값 ≠ 최신 값) 기존 충돌 처리(T-P2-405 TP2405-01과 같은 경로 · 문구)로 보낸다.
   - 시험: 이름만 고친 뒤 만료 → 다른 사람이 설명 변경 → 되살려 저장 → 설명 보존. 같은 칸 충돌 → 충돌 처리.
2. **TP6G7D-02 높음** `SystemPage.tsx:173` · `SessionGate.tsx:153-158` — SessionGate의 세션 확인 401이 셸을 내리면, 창 정리 효과가 주소가 아직 /system일 때 먼저 돌아 입력을 지우고 보관하지 못한다.
   - 고침: 401(세션 만료)을 확인한 경로에서 창이 내려가기 전에 보관한다(만료 신호를 먼저 알리고 그다음 이동 — 정리 효과는 ‘만료로 내려감’이면 지우지 않음).
   - 시험: 창을 연 채 세션 확인 요청만 401이 되는 경우(단위 + E2E 하나) 보관 · 되살림.
3. **TP6G7D-03 높음** `areaDraft.ts:25` · `authRedirect.ts:43-48` — /login이면 이유와 상관없이 보관한다(비밀번호 변경 전용 세션 403의 /login 이동에도 보관 · 되살림).
   - 고침: 인증 분기에서 **세션 만료로 확인된 경우에만** 보관 사유를 넘긴다. 그 밖의 /login 이동(비밀번호 변경 전용 403 · 일반 로그인 이동)에서는 보관하지 않는다.
   - 시험: 비밀번호 변경 전용 403 · 일반 이동에서 보관 키 없음.
4. **TP6G7D-04 높음** `LoginPage.tsx:170` — 다른 계정 보관 값 지우기가 비밀번호 로그인 완료 경로에만 있어, SSO 로그인 뒤 시스템 홈이 아닌 곳으로 가면 앞 계정 입력이 남는다(공용 PC).
   - 고침: 비밀번호 · SSO 모두 지나는 공통 지점(로그인한 계정을 처음 알게 되는 앱 셸 · 세션 확인 성공 지점)에서 다른 계정의 보관 키를 지운다.
   - 시험: SSO(또는 그 공통 지점을 거치는 다른 로그인) 뒤 시스템 홈이 아닌 화면에 도착해도 다른 계정 키가 지워짐.
- 중간 · 낮음(05 · 06 · 07)은 고치지 않는다(followups) — 다만 06의 ‘영역 삭제 · 권한 회수 때 되살리지 않음’ 단언이 위 고침과 함께 쉽게 붙으면 넣어도 된다.

## 제출(수정 회차 G1 — 실패했던 시험 + 고친 범위)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/area-draft.test.ts <새 · 바꾼 시험>` · E2E `e2e/behaviors/system-area-draft.spec.ts`(5GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% · 지적마다 RED → GREEN 증거 — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: 지적별 표(원인 file:line · 고침 · 시험 · 결과).
