역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-019-review.md(맨 끝 ‘재리뷰 3’ 절), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-019-fix4.md, 결정 D-092 덧붙임 8(조정자 확정 규칙 — 식별자로만 연결)
작업: T-P3-019 재리뷰 4 — `git diff 0eb0e7e0..8940b427`(수정 4만). worktree t-p3-019. 목업 · UX 문서 · 동작 목록.
모델 · effort: gpt-6.2-sol · high (재리뷰 4)
## 범위(속도 규칙 1 — 이 범위만)
- TP3019-R3-01: 엔터티 용어 연결이 **신청 항목의 ent(엔터티 식별자) → 승인 반영 때 남긴 termId로만** 되는지, 이름 · 후보 추정 규칙이 모두 지워졌는지, 확정 못 하면(용어 삭제 · ent/termId 없는 옛 문서) 신청 표시를 남기는지. 모델 열기 · stdRejudge · 표준 맞추기 [반영] 세 경로가 같은 함수. 신청을 만드는 경로(standardize.html 453 · term-wizard.html 710 · 시드 REQ-2026-0013)가 빠짐없이 ent를 남기는지, standardize 토스트(488) 건수가 실제 연결 행만인지.
- TP3019-R3-02: model.html 251 · app.js 1836 modelSnapArea · 3020 — area=A&snap=<B 문서>(B 조회 가능)이면 트리를 그리기 전에 B로 확정 → 트리 aria-current B. 수정 2 · 3에서 고친 경우(범위 밖 area 단독 · 범위 밖 보관 영역 · 잘못된 snap · 범위 밖 snap → 첫 허용 영역 + 안내 1회 + snap 제거)가 그대로인지.
- **규칙 자체(D-092 덧붙임 8)는 조정자 결정 — 다른 연결 규칙을 제안하지 않는다.** 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3019-R4-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 끝에 E2E 기대가 바뀌는 BH id 목록. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
