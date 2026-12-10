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
