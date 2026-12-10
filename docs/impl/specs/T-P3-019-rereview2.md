역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-019-review.md(맨 끝 ‘재리뷰 1’ 절), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-019-fix2.md, 결정 D-074 · D-084 §①
작업: T-P3-019 재리뷰 2 — `git diff dc7e80f3..eac02859`(수정 2만). worktree t-p3-019. 목업 · UX 문서 · 동작 목록.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1 — 이 범위만)
- TP3019-R1-01: entReqSettle(app.js 약 1815)이 승인된 용어 id를 먼저 저장하고 신청 표시를 지우는지, model.html:2768 · stdRejudge · 표준 맞추기 [반영](standardize.html:385) 세 경로가 같은 결과인지.
- TP3019-R1-02: entTermLegacy · entTermSeedLink · entComp(app.js 약 1802 ~ 1820) — 연결 칸 없는 옛 작업본 · 결재 사본 복원이 D-074대로인지, 이미 있는 연결을 덮지 않는지, ‘이름만 같음’을 준수로 잘못 세지 않는지.
- TP3019-R1-03: model.html 243 ~ 253 — 보관 영역 · snap 이동 전 범위 확인, 범위 밖이면 첫 허용 영역 + 안내 1회 + snap 제거, 범위 안 snap 이동은 그대로.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3019-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 끝에 E2E 기대가 바뀌는 BH id 목록. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
