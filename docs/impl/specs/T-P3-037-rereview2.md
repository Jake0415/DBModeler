역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-037-review.md(‘재리뷰 1’ 절과 조정자 판정), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-037-fix2.md, 결정 D-094(6) · D-091
작업: T-P3-037 재리뷰 2 — `git diff 8e3887f9..5ace1ef9`(수정 2만). worktree t-p3-037.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1 — 이 범위만)
- TP3037-R1-02: e2e/scenarios/s05-co-edit.spec.ts 592 · 602 — F-665 미니맵 표시 · 숨김(#sys-mini 보임 · #cv-mini 숨김)이 실행되는 시험에 있고, fixme에는 F-517 끌기 단언만 남았는지. 직렬 묶음 뒤 시험이 계속 도는지.
- TP3037-R1-01: e2e/auth/actor-mismatch.spec.ts — resetScenarioBeforeAll() 등록 · 실패 경로 restoreSeed()(TEMPLATE 재생성 + 지문 비교)로 격리했는지, 정상 경로 단언(409 · 새 비밀번호 401 · 옛 비밀번호 200)이 그대로인지, 다른 시험 파일에 영향이 없는지.
- TP3037-01 · 02 · 03 이전 판정 유지 확인. 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3037-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
