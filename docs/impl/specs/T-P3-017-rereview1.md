역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-017-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-017-fix1.md, D-091(단언 약화 금지)
작업: T-P3-017 재리뷰 1 — `git diff 53a3ea5a..c369b665`(수정 1만). worktree t-p3-017. 목업 docs/ux/mockups/model.html.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3017-01: ConfirmPanel.tsx 77 ~ 78 · 320 · 323 · 334 — 상세 조회 성공 신청만 건수 · 행에 들어가는지, 404 · 403 각각에서 행 · 건수 · 표가 나오지 않는지(존재 노출 0), 조회 중 · 실패(5xx) 때 표시가 오해를 주지 않는지.
- TP3017-02: CompBar.tsx firstBad(첫 미준수 속성 엔터티 우선, 엔터티 자체 미준수는 대체) · jumpBad(보기 밖이면 전체 보기로 바꾼 뒤 선택 · 가운데) · ModelPage.tsx:1418 — BH-model-065 · 목업 model.html 1651 · 2186과 같은지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3017-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
