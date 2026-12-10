역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-036-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-036-fix1.md, 결정 D-092 덧붙임 5(권한 없는 버튼 DOM 0)
작업: T-P3-036 재리뷰 1 — `git diff 92bf6006..a5604881`(수정 1만). worktree t-p3-036. 목업 · 동작 목록 · UX 문서.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만. 04 ~ 06 → F-940 ~ F-942 — 다시 지적하지 않는다)
- TP3036-01: app.js entTermHave(1888) · stdJudge 엔터티 행(1897 · 1903) · standardize.html 189 · 192 — 엔터티 행 판정과 적용이 같은 엔터티 용어 조회를 쓰는지, 같은 이름 엔터티 용어가 있으면 T-HAVE.
- TP3036-02: term-wizard.html 484 ~ 491 — 분석의 테이블명 행 상태를 stdJudge 공용 판정에서 가져오는지(진행 띠 · ① 미준수 수와 같은 결과).
- TP3036-03: model.html 45 · 314 ~ 315 · 511 — 권한 판정 뒤에만 [확정 신청] 생성(DOM 0), 담당 밖 모델러 흐리게 + 이유 유지, 잠긴 사본 처리.
- 동작 목록 · 변경 기록이 맞는지. 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3036-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
