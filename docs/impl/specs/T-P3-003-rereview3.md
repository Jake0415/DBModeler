역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-003-review.md(맨 끝 ‘재리뷰 1’ 절 — 재리뷰 2 내용은 아래 요약), 수정 지시서 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-003-fix3.md, D-091(단언 약화 금지)
재리뷰 2 요약: TP3003-R2-01 높음 — apps/web/src/session/actor.ts:102 /auth/me가 취소 직전에 끝나면 LoginPage 생존 확인보다 먼저 공유 캐시 · epoch를 바꿀 수 있음(TP108-03). 제안: await 직후 signal.aborted 확인.
작업: T-P3-003 재리뷰 3 — `git diff bb7b962c..a60e3b52`(수정 3만). worktree t-p3-003.
모델 · effort: gpt-6.2-sol · high (재리뷰 3)
## 범위(속도 규칙 1 — 이 범위만)
- TP3003-R2-01: actor.ts 103 ~ 105 recheckActor — await 직후 throwIfAborted가 무효화 · switchIdentity/applyIdentity · 나 캐시 기록보다 앞서는지, 다른 await 지점(응답 본문 읽기 등) 뒤에도 같은 빈틈이 없는지. AbortError를 호출부(LoginPage · 복원 포트)가 실패 안내 없이 조용히 처리하는지. 새 시험 [TP3003-R2-01]이 응답 도착 뒤 · 처리 전 취소를 실제로 재현하는지, 정상 경로(changed/same) 시험이 약해지지 않았는지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3003-R3-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
