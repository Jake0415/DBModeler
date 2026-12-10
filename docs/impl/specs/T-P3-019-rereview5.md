역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-019-review.md(맨 끝 ‘재리뷰 4’ 절), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-019-fix5.md, 결정 D-092 덧붙임 8(조정자 확정 규칙 — 식별자로만 연결)
작업: T-P3-019 재리뷰 5(마지막) — `git diff 8940b427..6d49452e`(수정 5만). worktree t-p3-019. 목업 · UX 문서 · 동작 목록.
모델 · effort: gpt-6.2-sol · high (재리뷰 5)
## 범위(속도 규칙 1 — 이 범위만)
- TP3019-R4-01: standardize.html 453 ~ 456 — 이름 · 약어가 같은 테이블명 행과 속성 행이 한 항목으로 합쳐지고, 테이블명 행이 있으면 엔터티 용어로 올라가며 ent가 남는지. 승인 반영 뒤 엔터티가 승인 termId로 연결되는지.
- TP3019-R4-02: standardize.html 491 ~ 493 — 토스트 건수가 실제로 연결된 행만인지(신청 표시로 남긴 행 제외).
- TP3019-R4-03: app.js 3019 ~ 3025(treeModels) · 3152 · 3219 — 조회 가능한 보관 영역 B가 트리를 그리기 전에 목록에 들어가고 ‘(보관)’ 표시 · aria-current가 붙는지. 잘못된 snap · 범위 밖 분기(수정 2 · 3 · 4)가 그대로인지.
- 동작 목록 BH-standardize-042 · 057 · BH-model-005 · 03-erd-editor 변경 기록이 목업 동작과 같은지.
- **규칙 자체(D-092 덧붙임 8)는 조정자 결정 — 다른 연결 규칙을 제안하지 않는다.** 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3019-R5-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 끝에 E2E 기대가 바뀌는 BH id 목록. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
