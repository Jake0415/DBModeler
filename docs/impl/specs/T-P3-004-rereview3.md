역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-004-review.md(재리뷰 2와 조정자 판정), 목업 docs/ux/mockups/approvals.html(830 ~ 836 · 903 ~ 910). 수정 3 지시서 내용은 아래 ‘수정 3 지시 요약’에 있다.
작업: T-P3-004 재리뷰 3 — git diff 874da40c..864120f8(수정 3만). worktree t-p3-004. packages(rules · domain · db · api-client 계약).
모델 · effort: gpt-6.2-sol · high (리뷰)

## 수정 3 지시 요약
- 한 처리 id(opId)는 결정 하나에만 묶는다. 복원 대상은 그 결정과 같은 처리에서 반려 표시한 항목뿐이다.
- 같은 문서에서 이미 결정 행이 쓴 opId로 들어온 결정은 처리 id 없음으로 본다.
- 0026에 (doc_id, op_id) 부분 유일 색인을 둔다.
- 계약에 409 CONFLICT_STATE OP_ID_USED를 적는다. 서버 구현은 005가 한다.

## 볼 것
- TP3004-R2-01이 고쳐졌는가(고쳐짐 / 남음). 소비된 opId의 반려 이력이 새 승인의 복원 대상에 들어가지 않아야 한다. 결정 뒤에 남은 반려 표시는 어느 결정에도 묶이지 않아야 한다.
- 0026이 기존 행에 안전한가. ADD COLUMN IF NOT EXISTS 뒤 부분 유일 색인이고, 지우는 문장이 없어야 한다.
- 시험이 실제 실패를 잡는가.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.
- 조정자 판단(지적하지 않음):
  - 중간 04 · 05는 F-1039 · F-1040이다.
  - exportsRenderInput 실패 4건은 502(main 병합 중) 몫이다.
  - typecheck는 F-397 환경 문제다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3004-R3-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- R2-01이 고쳐짐인지 남음인지 적는다.
- 6줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
