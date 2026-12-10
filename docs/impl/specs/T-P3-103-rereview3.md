역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-103-review.md(재리뷰 2), 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-103-fix3.md, 계약 packages/api-client/contract/fragments/dict-batch.openapi.json, docs/arch/01-backend-architecture-v1.md §13.4(잠금 순서)
작업: T-P3-103 재리뷰 3 — git diff cc28be5e..218feb4b(수정 3만). worktree t-p3-103. apps/api.
모델 · effort: gpt-6.2-sol · high (리뷰)

## 이전 지적(재리뷰 2 치명 1 · 높음 2)
- TP3103-R2-01 치명 · dict-batch-ctx.ts:173 — 기준본 시점 도메인 이름을 td.done_at 조건으로 골라 개명 이력을 버린다. 이름이 재사용되면 도메인 참조가 바뀐다.
- TP3103-R2-02 높음 · dict-batch.service.ts:343 — FOR SHARE 대기 중 같은 항목이 반영되면 CONFLICT_STALE_REVISION으로 빠져, DICT_BATCH_CHANGED와 rows가 없다.
- TP3103-R2-03 높음 · dict-batch-ctx.ts:41 — 보존 확인과 변경 키 조회가 서로 다른 스냅샷이라, 정리 경합 때 빈 결과가 나오고 빠짐 행도 누락된다.

## 볼 것
- R2-01 ~ 03이 고쳐졌는가(각각 고쳐짐 / 남음). 시험이 실제 실패를 잡는가(잠금 경합 시험이 결정적인가).
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.
- 조정자 판단(지적하지 않음): F-1052 · F-1016은 범위 밖. typecheck 임시 접합은 F-397.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3103-R3-을 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다. 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
