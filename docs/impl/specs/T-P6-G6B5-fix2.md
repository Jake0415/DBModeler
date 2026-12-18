# T-P6-G6B5 수정 2 — 재리뷰 1 높음 1(TP6G6B5-RR1-01 — 이전 01 안 고쳐짐: 물리 기준 쓰기 보류가 풀릴 때 후보 정리가 다시 돌지 않음)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: FE(apps/web). 모델 claude-opus-5-5 · medium · **수정 2**.
- worktree t-p3-106, 브랜치 그대로 `Jake0415/t-p6-g6b5`(`git log --oneline -1`이 169667b2). DB 이름 기존 `Jake0415/t-p6-302d`.
- 재리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/review-g6b5-rr1.md — RR1-01만 고친다(02 · 03은 고쳐짐 — 건드리지 않는다).

## 할 것 — RED → GREEN
1. **TP6G6B5-RR1-01**(apps/web/src/pages/model/cand/useModelCands.tsx:65 · apps/web/src/pages/model/phys/usePhysSync.ts:134): 기준 생성 응답(성공 · 409 CONFLICT_STALE_REVISION 등)이 쓰기 보류를 풀 때 렌더가 일어나지 않으면 후보 정리 · 토스트가 다음 렌더까지 밀린다. 보류 해제가 구독 가능한 상태 변경(상태 · 스토어 · 콜백)으로 알려져 후보 정리 효과가 다시 돌게 한다. **실제 usePhysSync와 useModelCands를 함께 쓰는 회귀 시험**(이름에 [TP6G6B5-RR1-01] — 가짜 훅으로 렌더를 강제하지 않는다): 캐시된 승인 후보 · 기준 생성 응답 지연 → 지연 중 속성 · 토스트 그대로 → 응답(성공 · 409 두 경우) 뒤 별도 렌더 없이 한 번만 갱신. 기존 [TP6G6B5-01] 시험 그대로 통과.

## 제출(G1 — 수정 회차)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 web 시험>` · 바꾼 파일 커버리지 — 명령마다 통과 · 실패 · 건너뜀. 커밋 후 `worker_done`(RED 증거 · 시험 수 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2 · G6 보강.
