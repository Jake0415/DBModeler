# T-P3-005 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 079311c7)
- 치명 0 · 높음 3 · 중간 4 · 낮음 0 · outcome failed(정적 리뷰)
- TP3005-01 높음 · approvals.service.ts:655 — 실행 취소와 재신청의 잠금 순서가 반대라, 교착이 나면 409 대신 500이 난다(§13.4).
- TP3005-02 높음 · model-effects.ts:108 — 버전 잠금과 편집 순번 조회를 한 문장에서 해서, 잠금 대기 중 커밋된 편집을 놓치고 옛 사본을 복원한다.
- TP3005-03 높음 · undo.ts:18 — recheck_fail은 rev를 올리지 않아, 최종 재검사가 실패한 뒤에도 앞 단계 승인을 되돌릴 수 있다.
- TP3005-04 중간 · catalog.service.ts:389 — 멱등 재생이 현재 reviewStep · reviewDocId를 합친다(F-724).
- TP3005-05 중간 · approvals.service.ts:672 — 실행 취소 감사에 시스템 코드와 원 결정의 forId가 없다(§13.6).
- TP3005-06 중간 · model-work.test.ts:481 — 사건 감사 403 FORBIDDEN_SCOPE 시험이 없다.
- TP3005-07 중간 · approvals-p3-005.test.ts:241 — 재검사 성공 시험이 문제 목록을 단언하지 않는다(F-828).
- 조정자 판정: 높음 3건은 막는 실패 → 수정 1. 004 수정 2 반영과 F-754 값을 함께 한다. 04 ~ 07은 F-1062 ~ F-1065.

## 재리뷰 1 (gpt-6.2-sol · medium)
- 치명 0 · 높음 1 · outcome failed(정적 재리뷰)
- 이전 지적: 01 · 02 · 03 고쳐짐. opId 저장 · OP_ID_USED 409 · 결정 행 전달 · F-754 다섯 필드는 계약대로.
- TP3005-R1-01 높음 · approvals.service.ts:712 — 실행 취소(버전 → 문서, 647행)와 새 반려(문서 → 버전, 743 · 795행)가 서로 반대 순서로 잠가, 교착 때 한 요청이 500이 된다(수정 1이 바꾼 잠금 순서의 회귀).
- followup 후보: 공개 OpenAPI의 승인 · 항목별 반려 409 응답에 OP_ID_USED 예시가 빠졌다 → F-1076
- 조정자 판정: R1-01은 막는 실패. 004 재리뷰 4 결과를 본 뒤 수정 2에서 004 수정 4의 시그니처 변경(apprUndoWithItems(rows, decisionId))과 함께 고친다.

## 재리뷰 2 (gpt-6.2-sol · medium)
- 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과. R1-01 고쳐짐: 모든 결재 경로가 버전 → 문서 순서로 잠근다. 40P01 → 롤백 뒤 409 CONFLICT_STALE_REVISION(실행 취소는 detail.undo UNDO_CHANGED), 자동 재시도 없음. 004 수정 4 연동(이력 행 id) 맞음.
- followup 후보 → F-1081(실제 40P01에서 부분 반영 없음 통합 시험)
- 조정자 판정: 통과 → 004 · 005 · 006 함께 병합.
