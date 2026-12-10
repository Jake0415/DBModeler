역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-004-review.md(재리뷰 3), 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-004-fix4.md, 결정 docs/impl/decisions/D-097*
작업: T-P3-004 재리뷰 4 — git diff 864120f8..777eb4c8(수정 4만). worktree t-p3-004. packages.
모델 · effort: gpt-6.2-sol · high (리뷰)

## 이전 지적(재리뷰 3 높음)
- TP3004-R3-01(R2-01 남음): packages/rules/src/appr-undo.ts:210 — 같은 사람 · 단계 · opId의 새 승인이 이력에 아직 없으면 기존 승인으로 인식해 그 승인의 반려 항목을 돌려준다.

## 함께 볼 것(수정 4에 더한 일)
- 결정을 이력 행 id(doc_history.id)로만 찾는다: apprUndoWithItems(rows, decisionId), ApprOpRow.id, ApprOpDecision 삭제, apprLiveHist도 같은 규칙.
- 0026 앞 (doc_id, op_id) 결정 중복 점검: RAISE EXCEPTION(건수 · 지우지 않음).

## 볼 것
- R3-01이 고쳐졌는가(고쳐짐 / 남음). 이 부류(결정 식별)가 닫혔는가.
- 시험이 실제 실패를 잡는가. 0026 중복 점검이 데이터를 지우지 않는가.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.
- 조정자 판단(지적하지 않음): 005 서버 쪽 시그니처 맞춤은 005 몫이다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3004-R4-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다. 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
