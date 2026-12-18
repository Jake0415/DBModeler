# T-P6-G6B4 수정 3 — 재리뷰 2 높음 1(TP6G6B4-RR2-01 수정 2가 만든 회귀: SSE 줄을 첫 쪽에만 합쳐 다음 쪽에 같은 id가 있으면 두 건 · 읽음 상태 잃음)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: FE(apps/web). 모델 Codex gpt-6.3-astra · high · **수정 3**(CLAUDE.md 모델 규칙 — 수정 3 ~ 5).
- worktree t-p3-105, 브랜치 그대로 `Jake0415/t-p6-g6b4`(`git log --oneline -1`이 467308bc). DB 이름 기존 `Jake0415/t-p6-401b`.
- 재리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/review-g6b4-rr2.md · 앞 재리뷰: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/review-g6b4-rr1.md(RR1-01은 고쳐짐 — 그 동작과 시험 '[F-1121 · TP6G6B4-RR1-01]'을 지킨다).

## 할 것 — RED → GREEN
1. **TP6G6B4-RR2-01**(apps/web/src/notify/useNotify.ts:87): 캐시에 넣을 때 요청 중 받은 SSE 줄을 합치는 보정이 첫 쪽 id만 본다. **응답 전체 쪽(모든 pages)에서 id를 확인해 어디에도 없는 SSE 줄만 첫 쪽에 더하고**, 같은 id가 겹치면 조회 응답 · 지금 캐시에 반영된 읽음 상태(readAt)를 지킨다(BH-_shell-035). 시험(이름에 [TP6G6B4-RR2-01]): 상한 → 다음 쪽 응답 지연 → 그 응답에 readAt 있는 id 1 · 반영 전 같은 id readAt null SSE → 반영 뒤 id 1이 캐시 전체에 한 건 · 읽음 상태. 기존 notify.test 32건 그대로 통과.
- RR1-02(버퍼 100건)는 F-1915 — 고치지 않는다.

## 제출(G1 — 수정 회차)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/notify.test.ts` · useNotify.ts 커버리지 — 명령마다 통과 · 실패 · 건너뜀. 커밋 후 `worker_done`(RED 증거 · 시험 수 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + gpt-6.3-astra high · 수정 3 · G6 보강.
