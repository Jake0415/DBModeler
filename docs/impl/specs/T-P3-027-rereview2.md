역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-027-review.md(맨 끝 ‘재리뷰 1’ 절), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-027-fix2.md, D-091(단언 약화 금지)
작업: T-P3-027 재리뷰 2(마지막) — `git diff 36d3e55d..43779242`(수정 2만). worktree t-p3-027.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1 — 이 범위만)
- TP3027-R1-01: e2e/fixtures/actor-header.ts 184 ~ 250 verifyActorHeader — 경로마다 공용 fetch 감쌈을 풀고 새 문맥으로 request 문맥 · page.request를 독립 점검하는지(한 경로 설치가 다른 경로 점검을 통과시키지 않는지), 오류에 경로 이름 · Playwright 판 · 콜백 이름이 들어가는지, 242 감쌈 복원이 실패 경로(예외)에서도 되는지, 점검 중 감쌈을 푼 사이 다른 요청이 헤더 없이 나가지 않는지(globalSetup 시점). 새 시험(콜백 하나씩 끔) 2건이 실제로 각 경로 누락을 잡는지, muteActorHeaderListenerForTest(162) which 인자가 운영 경로에 영향이 없는지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3027-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
