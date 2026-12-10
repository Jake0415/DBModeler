역할: reviewer
먼저 읽기: docs/arch/01-backend-architecture-v1.md §13.4(잠금 순서), 계약 packages/api-client/contract/fragments/approvals.openapi.json(approvalsUndo · opId · OP_ID_USED), followups F-754
작업: T-P3-005 재리뷰 1 — `git diff 079311c7..e1ab7dcc -- apps/api`(수정 1만. 004 병합분 packages는 보지 않는다). worktree t-p3-005.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 이전 지적(리뷰 1 높음)
- TP3005-01: 실행 취소와 재신청이 서로 반대 순서로 잠가, 교착이 나면 409 대신 500이 된다.
- TP3005-02: 버전 잠금과 편집 순번 조회를 한 문장에서 해, 잠금 대기 중 커밋된 편집을 놓친다.
- TP3005-03: recheck_fail이 rev를 올리지 않아, 최종 재검사 실패 뒤에도 앞 단계 승인을 되돌릴 수 있다.

## 함께 볼 것(수정 1에 더한 일)
- 004 수정 2 · 3 반영:
  - opId 저장
  - 이미 쓴 opId에 409 CONFLICT_STATE OP_ID_USED(23505 변환 포함)
  - apprUndoWithItems에 결정 행을 그대로 넘김
- F-754 값: readd · tableReadd · entityDesc · entityChange · entityWas

## 볼 것
- 01 ~ 03이 고쳐졌는가(각각 고쳐짐 / 남음).
- 위 추가분이 계약대로인가.
- 시험이 실제 실패를 잡는가.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.
- 조정자 판단(지적하지 않음):
  - 중간 04 ~ 07은 F-1062 ~ F-1065다.
  - 생성 타입은 502 병합 뒤 다시 만든다.
  - 위임 표는 P4라서 대리 경로는 rules 시험으로만 본다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3005-R1-을 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다.
- 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
