역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-004-review.md(리뷰 1과 조정자 판정), 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-004-fix1.md, 결정 D-097, docs/arch/01-backend-architecture-v1.md §13.2 · §13.4, 목업 docs/ux/mockups/approvals.html(830 ~ 836 · 903 ~ 910)
작업: T-P3-004 재리뷰 1 — git diff 89f2f0a0..5acde728(수정 1만). worktree t-p3-004. 계약(rules · domain · OpenAPI · 0025).
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- TP3004-01 · 02 · 03이 고쳐졌는지(각각 고쳐짐 / 남음): 01 원래 결정 단계 권한 · 범위 · 위임 재검사 → UNDO_FORBIDDEN 403, 02 같은 처리에서 반려한 항목 · 풀린 예약 복원(items.restore · reservations.restore_items), 03 0025 ERD 메타 검사가 기존 진행 중 행 갱신 · 실패 전환을 막지 않고 새 메타 · 완료 전환만 검사(트리거).
- 시험이 실제 실패를 잡는지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
- 조정자 판단(지적하지 않음): 중간 04 · 05(F-1039 · F-1040). exportsRenderInput 실제 문서 없음 4 실패는 502 몫. typecheck는 main 옛 dist 환경 문제.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3004-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
