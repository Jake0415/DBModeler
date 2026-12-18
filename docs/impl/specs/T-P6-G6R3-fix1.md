# T-P6-G6R3 수정 1 — 리뷰 1 높음 2(복원 대기 상한 · 진행 띠 닫은 뒤 재시도)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: E2E 시험 환경 + FE(apps/web). 모델 claude-opus-5-5 · medium · **수정 1**. worktree t-p3-102, 브랜치 Jake0415/t-p6-g6r3(지금 HEAD 31efb8ce에서 이어서 — 새로 checkout -B 하지 않는다). DB · 포트는 그대로.
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G6R3.md. 리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g6r3.txt · 앞 회차 보고: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/report-g6r3.md
- **공용 패키지 · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다.**

## 막는 지적(고친다 — 지적마다 RED 시험 먼저)
1. **TP6G6R3-01 높음** `e2e/fixtures/scenario-db.ts:248` — DB 연결 · 질의와 /readyz 응답을 다 기다린 뒤에야 30초 상한을 본다. 하나가 응답하지 않으면 Playwright 훅이 먼저 시간 초과하고, 30초 뒤 listening이면 성공으로 처리한다.
   - 고침: 남은 시간 안에서 DB 연결 · 질의와 HTTP 요청을 각각 중단(타임아웃 · AbortSignal)하고, 성공을 돌려주기 전에도 기한을 확인한다. 기한을 넘기면 무엇을 기다렸는지 담은 분명한 오류.
   - 시험: 응답하지 않는 프로브(멈춘 DB 질의 · 멈춘 HTTP)로 상한 안에 오류 · 메시지를 단언, 기한 뒤 listening은 실패(sess-rev-wait 시험에).
2. **TP6G6R3-02 높음** `apps/web/src/pages/model/ModelFlowBand.tsx:80` — [닫기]가 enabled를 꺼도 이미 예약된 재시도가 닫은 뒤 요청을 보낸다(stale → 503 → 닫기).
   - 고침: 조회가 비활성화(닫기 · 언마운트 · 대상 전환)될 때 현재 영역 · 버전 쿼리를 명시적으로 취소하고 예약된 재시도 · 폴링이 더 나가지 않게 한다.
   - 시험: 가짜 시계로 stale → 503 → [닫기] 뒤 요청 수가 늘지 않음. 대상 전환 뒤 이전 응답이 새 띠에 반영되지 않음.
- 중간 03(building · stale 기한 없는 폴링 · 재시도 소진 뒤 다시 시작) · 04(시험 간격 단언 약함)는 고치지 않는다(followups) — 다만 02 고침과 함께 ‘재시도 소진 뒤 그 주기 폴링 멈춤’이 쉽게 붙으면 넣어도 된다.

## 제출(수정 회차 G1 — 실패했던 시험 + 고친 범위)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-flowband.test.ts` · E2E `e2e/fixtures/sess-rev-wait.spec.ts` · `e2e/auth/sess-rev-restore.spec.ts`(5GB 이상) · 바꾼 파일 커버리지 80% · RED → GREEN 증거(커밋 해시 · 실패 메시지). 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. 커밋 메시지: 이모지 + 범위 + 요약 + ‘opus-5-5 medium 수정 1’.
끝나면 worker_done(요약 · 커밋 · 명령 결과).
