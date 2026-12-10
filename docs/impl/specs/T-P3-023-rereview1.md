역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-023-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-023-fix1.md, D-091(단언 약화 금지)
작업: T-P3-023 재리뷰 1 — `git diff b9494dd9..3e2ff168`(수정 1만). worktree t-p3-023.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3023-01: ModelDocParts ModelChecksTab — 신청 시점 check 없을 때 기존 미준수(d.bad) · 표준 예외 행 · ‘제출 사본으로 다시 검사’ 안내가 approvals.html 462 ~ 468 · BH-approvals-086과 같은지.
- TP3023-02: SnapItemsTab — 재추가 판정을 검색 · 페이지 전에 전체 비교(limit 200 전체 조회)로 하는지, 200 넘는 문서에서 판정이 빠지지 않는지(빠지면 근거와 함께 판단), 추가 조회가 화면 조회 단언(161)을 약하게 한 것이 아닌지.
- TP3023-03: DocPanel useAreaEdit `d.req === me.id` — 완료 띠가 신청자 본인에게만, E2E 163이 같은 영역 model.edit 비신청자로 숨김을 확인하는지(준비는 API — DB 직접 insert 없음).
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩. 작업자가 불안정으로 본 105/106(submitDoc 30초 대기)이 실제로 불안정인지 한 줄 의견.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3023-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
