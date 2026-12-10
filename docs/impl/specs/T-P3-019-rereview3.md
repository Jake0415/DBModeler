역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-019-review.md(맨 끝 ‘재리뷰 2’ 절 — 저장 전이면 아래 요지), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-019-fix3.md, 결정 D-074 · D-084 §①
작업: T-P3-019 재리뷰 3 — `git diff eac02859..0eb0e7e0`(수정 3만). worktree t-p3-019. 목업 · UX 문서 · 동작 목록.
모델 · effort: gpt-6.2-sol · high (재리뷰 3)
## 범위(속도 규칙 1 — 이 범위만)
- TP3019-R2-01: entTermOfDoc(app.js 1811 ~ 1823)이 **이름이 아니라 신청 문서의 사전 반영 이력**으로 승인 용어를 확정하는지, 확정 못 하면 신청 표시를 남기는지, 여러 후보일 때 고르는 규칙(old[0] 이름 일치 · 반려 없이 하나만 추가)이 엉뚱한 용어를 고를 수 없는지. 모델 열기 · stdRejudge · 표준 맞추기 [반영] 세 경로가 같은 함수.
- TP3019-R2-02: model.html 246 ~ 253 — 유효한 snap이면 문서 영역의 조회 범위로 판단(범위 안 → 문서 영역으로 안내 없이 이동, 범위 밖 → 첫 허용 영역 + 안내 1회 + snap 제거). 수정 2에서 고친 경우(범위 밖 area 단독 · 범위 밖 보관 영역 · 잘못된 snap)가 그대로인지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3019-R3-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 끝에 E2E 기대가 바뀌는 BH id 목록. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
