역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-027-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-027-fix1.md, D-091(단언 약화 금지)
작업: T-P3-027 재리뷰 1 — `git diff 84249456..36d3e55d`(수정 1만). worktree t-p3-027.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3027-01: e2e/fixtures/actor-header.ts verifyActorHeader() · e2e/fixtures/actor-header-setup.ts(globalSetup) — request 문맥 · page.request 각각 실제 헤더 전달을 확인하고, 빠지면 판 · 원인을 담은 오류로 시험 실행 전체가 멈추는지. globalSetup 한 번 점검이 작업자(worker) 프로세스의 실제 설치 경로와 같은 코드를 지나는지(점검만 통과하고 작업자에서는 빠질 수 있는지). 로컬 echo 서버가 정리되는지. 단위 시험(계측 콜백 미호출 흉내)이 실제로 그 경우를 잡는지.
- TP3027-02: actor-header.ts 49 ~ 60 · currentActorId — 문맥별 WeakMap, 키 = API 출처 + 쿠키 값. 같은 쿠키 두 문맥 시험이 각각 조회를 단언하는지.
- 작업자 보고: model-history.spec.ts 1 실패(화면 api-client의 checkpoints restore 409 SESSION_ACTOR_MISMATCH — T-P3-003 범위로 봄)가 이번 변경과 무관한지 한 줄.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3027-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
