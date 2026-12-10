역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-005-review.md(재리뷰 1), 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-005-fix2.md, docs/arch/01-backend-architecture-v1.md §13.4(잠금 순서), 계약 packages/api-client/contract/fragments/approvals.openapi.json
작업: T-P3-005 재리뷰 2 — git diff 1dd5d67f..514ee920 -- apps/api(수정 2만. 1dd5d67f는 004 병합). worktree t-p3-005.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 이전 지적(재리뷰 1 높음)
- TP3005-R1-01: 실행 취소(버전 → 문서)와 새 반려(문서 → 버전)가 반대 순서로 잠가, 교착 때 한 요청이 500이 된다(approvals.service.ts:712).

## 함께 볼 것(수정 2에 더한 일)
- 결재 경로(실행 취소 · 재신청 · 새 반려 · 승인)의 잠금 순서를 §13.4 하나(버전 → 문서)로 통일했다.
- 교착(40P01)이 나면 409로 바꾸는 안전망을 더했다 — 계약 오류 코드와 맞는가, 트랜잭션 재시도 · 부분 반영이 없는가.
- 004 수정 4 시그니처 맞춤: apprUndoWithItems(rows, decisionId = doc_history.id), 이력 rows의 id.

## 볼 것
- R1-01이 고쳐졌는가(고쳐짐 / 남음). 시험이 실제 교착 · 순서를 잡는가.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.
- 조정자 판단(지적하지 않음): F-1062 ~ F-1065 · F-1076. 생성 타입은 502 병합 뒤 다시 만든다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3005-R2-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다. 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
