역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-037-review.md(‘재리뷰 2’ 절과 조정자 판정), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-037-fix3.md, 결정 D-094(6) · D-091
작업: T-P3-037 재리뷰 3 — `git diff 5ace1ef9..d7909c4c`(수정 3만). worktree t-p3-037.
모델 · effort: gpt-6.2-sol · high (재리뷰 3)
## 범위(속도 규칙 1 — 이 범위만)
- TP3037-R2-01: e2e/auth/actor-mismatch.spec.ts — 시험 본문에서 restoreSeed() 호출이 없어졌는지, 실패 경로 복원 · 지문 비교가 resetScenarioBeforeAll이 등록한 afterAll 한 곳에서 한 번만 도는지(시작 초기화를 기다린 뒤, 제한 시간이 복원 실측보다 긴지), 본문 제한 시간 초과 때 DROP/CREATE가 겹칠 길이 남았는지. 지문 읽기 감싸기가 DB를 바꾸지 않는지.
- 정상 경로 단언(409 · 새 비밀번호 401 · 옛 비밀번호 200) · R1-02 미니맵 수정 · TP3037-01 ~ 03 이전 판정 유지 확인. 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3037-R3-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
