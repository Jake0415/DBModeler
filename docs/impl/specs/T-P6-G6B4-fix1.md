# T-P6-G6B4 수정 1 — 리뷰 1 높음 2(TP6G6B4-01 · 02) + 04(이번 수정의 재조회 반복)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: FE(apps/web). 모델 claude-opus-5-5 · medium · **수정 1**.
- worktree t-p3-105, 브랜치 그대로 `Jake0415/t-p6-g6b4`(`git log --oneline -1` 확인). DB 이름 기존 `Jake0415/t-p6-401b`.
- 리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/review-g6b4-r1.md — 01 · 02 · 04를 고친다. 03(중간, model-versions 잠금 대기)은 고치지 않는다(조정자가 followups로).

## 할 것 — RED → GREEN(시험 먼저 커밋 → 실패 확인 → src)
1. **TP6G6B4-01**(F-1165, rules/Dialogs.tsx:71): [다시 시도] 전에 지금 기준을 조회해, 판이 같으면 기존 키로 이어가고 바뀌었으면 기존 onStale 경로(입력 보존)로. 시험: v3 영향 작업 202 응답 유실 → 다른 사람이 v4 저장 → [다시 시도] 시 서버가 같은 키의 v3 응답을 재생해도 저장 버튼이 켜지지 않고 onStale.
2. **TP6G6B4-02**(F-1121, notify/NotifyBell.tsx:165 · shell/ShellWatch.tsx:73 CrossTabWatch): 계정 전환 감시와 종 버튼이 같은 안내 토스트를 재사용. 시험은 전환 직후 · 첫 클릭 뒤 · 반복 클릭 뒤 각각 **정확히 1개**.
3. **TP6G6B4-04**(F-1121, notify/useNotify.ts:86): RELOAD_MAX가 한 번의 조회에만 적용돼 옛 답이 계속되면 0ms 타이머로 새 조회가 끝없이 반복될 수 있다 — 전체 재조회 횟수에 상한(또는 SSE 새 신호가 올 때만 다시) · 시험: 서버가 계속 옛 답을 주면 조회 수가 상한에서 멈춤.

## 제출(G1 — 수정 회차)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/notify.test.ts apps/web/test/idempotency.test.ts apps/web/test/rules` · 바꾼 파일 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀. 커밋 후 `worker_done`(지적별 RED 증거 · 커밋 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
