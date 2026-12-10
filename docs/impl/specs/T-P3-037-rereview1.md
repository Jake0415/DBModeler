역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-037-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-037-fix1.md, 결정 D-094(6) · D-091(단언 약화 금지)
작업: T-P3-037 재리뷰 1 — `git diff 229407b3..8e3887f9`(수정 1만). worktree t-p3-037.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만. 04 → F-960 — 다시 지적하지 않는다)
- TP3037-01: e2e/auth/actor-mismatch.spec.ts 38 ~ 78 — 성공할 입력(맞는 현재 비밀번호)으로 불일치 쓰기 → 409 뒤 서버 상태 그대로(새 비밀번호 401 · 옛 비밀번호 200)를 API로 단언하는지, 원복 경로(실패 횟수 0)가 다른 시험 · 시드 지문을 흐리지 않는지.
- TP3037-02: e2e/scenarios/s05-co-edit.spec.ts 588 ~ 630 — 누른 직후 기준 · 끄는 중 · 놓은 뒤 이동 단언이 맞는지. 제품에 미니맵 끌기가 없어(F-517) 그 단언을 별도 test.fixme로 뗀 것이 D-091 · D-094 6에 맞는지(단언을 약하게 만들지 않았는지, 직렬 묶음 뒤 시험이 계속 도는지).
- TP3037-03: e2e/behaviors/model-p3cov.spec.ts 233 ~ 243 — 시스템 DBMS 확인 + 그 DBMS의 정확한 타입 단언.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3037-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
