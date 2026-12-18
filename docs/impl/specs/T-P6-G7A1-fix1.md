# T-P6-G7A1 수정 1 — 리뷰 1 높음 1(worker 공통표준 반영에도 dict 신호)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: BE(apps/worker). 모델 claude-opus-5-5 · medium · **수정 1**. worktree t-p3-104, 브랜치 Jake0415/t-p6-g7a1(지금 HEAD 190f5f3d에서 이어서 — 새로 checkout -B 하지 않는다). DB · 포트는 그대로.
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G7A1.md. 리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7a1.txt
- **packages/* · 목업 · 잠금 파일 · docs/impl은 이번 수정에서 바꾸지 않는다.**

## 막는 지적(고친다 — RED 시험 먼저)
1. **TP6G7A1-01 높음** `apps/worker/src/jobs/common-apply.ts:141` — 공통표준 마지막 승인은 worker가 반영한다. worker가 사전 항목 · 결재 완료를 커밋해도 `dict` 신호가 나가지 않아, 결재를 볼 수 없는 모델 화면이 이 경로에서 표준 연결 판정을 다시 읽지 않는다.
   - 고침: worker 반영 트랜잭션 안에서 기존 `signalChanged`(API와 같은 방식 — 트랜잭션 커밋 때만 전달되는 NOTIFY)로 `dict` 신호를 보낸다. worker의 다른 사전 반영 경로(있으면 — 사전 일괄 반영 등)도 같은지 찾아 함께 맞추고 보고에 목록을 적는다.
   - 시험: 기존 공통표준 통합 시험(또는 새 통합)에 커밋 때 dict 신호 1건 · 롤백 때 0건 단언 RED → GREEN.
- 중간(02 ~ 05)은 고치지 않는다(followups).

## 제출(수정 회차 G1)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/worker/<바꾼 시험>` · 바꾼 worker 통합 파일 하나씩(5GB 이상) · 바꾼 파일 커버리지 80% · RED → GREEN 증거 — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: 고친 경로 목록 · 시험 · 결과.
