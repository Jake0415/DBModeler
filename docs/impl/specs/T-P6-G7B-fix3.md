# T-P6-G7B 수정 3 — 재리뷰 2 높음 1(TP6G7B-RR2-01 수정 2 회귀: 지연 ACK 뒤 영역을 두 번째로 복구하면 restoreHold가 남아 새 편집이 송신되지 않음)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 공동 편집 FE(apps/web). 모델 Codex gpt-6.3-astra · high · **수정 3**(CLAUDE.md 모델 규칙 — 수정 3 ~ 5).
- worktree t-p3-103, 브랜치 그대로 `Jake0415/t-p6-g7b`(지금 HEAD 274e84bc에서 이어서 — 새로 checkout -B 하지 않는다). DB · 포트는 그대로.
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G7B.md · 수정 1 D:/project/DBModeler/docs/impl/specs/T-P6-G7B-fix1.md · 수정 2 D:/project/DBModeler/docs/impl/specs/T-P6-G7B-fix2.md. 재리뷰 2 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7brr2.txt · 재리뷰 1: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7brr1.txt.
- **공용 패키지 · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다.** 수정 2에서 고친 동작(RR1-01 type-guard 바뀐 칸만 판정 · RR1-03 쓰기 허용 알림이 거듭 와도 [다시 시도] 전에는 보류 프레임 송신 없음)과 그 시험을 지킨다.

## 막는 지적(고친다 — RED 시험 먼저)
1. **TP6G7B-RR2-01 높음(수정 2 회귀)** `apps/web/src/pages/model/collab/session.ts:888` — 첫 영역 복구 뒤 지연 ACK가 와서 미확인 편집이 0건이 되어도 `restoreHold`가 남는다. 영역을 다시 정리 · 복구하면 `saveFailed`만 풀려 화면은 저장 완료 · [다시 시도] 사라짐인데 이후 새 편집이 송신되지 않고 저장 중에 머문다.
   - 고침: ACK로 미확인 편집이 모두 확인되면 영역 복구로 생긴 송신 보류(`restoreHold`)와 저장 실패 표시를 함께 해제한다. 미확인 편집이 남아 있는 동안은 [다시 시도]까지 보류를 유지한다(RR1-03 동작 유지).
   - 시험(세션 단위): ① 복구 → 지연 ACK로 미확인 0건 → 보류 해제 · 새 편집 송신. ② 복구 → 지연 ACK → 두 번째 정리 · 복구 → 새 편집이 저장(송신 · ACK)됨. ③ 미확인 편집이 남은 복구 → 쓰기 허용 알림 두 번 → 송신 없음 → [다시 시도] 뒤 송신(기존 시험 유지).
- 재리뷰 2의 다른 새 지적은 없다. 범위를 넓히지 않는다.

## 제출(수정 회차 G1 — 실패했던 시험 + 고친 범위)
`npm run typecheck`(web 단계가 main의 옛 dist 때문에 실패하면 수정 1 · 2처럼 확인하고 보고) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바뀐 web 시험>` · E2E BH-model-035 파일(5GB 이상일 때) · 바꾼 파일 커버리지 80% · RED → GREEN 증거(커밋 해시 · 실패 메시지). 명령마다 통과 · 실패 · 건너뜀 수를 적는다.
끝나면 worker_done(요약 · 커밋 · 명령 결과).
