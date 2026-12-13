# T-P4-002b 수정 5(마지막) — 재리뷰 4 높음 1(화면 이력에 없는 저장이 서버 이력 칸을 씀)



- worktree t-p3-101, 이 작업 브랜치 그대로(main 다시 합치지 않음). 역할 BE+FE. 모델 claude-opus-5-5 · **high**(수정 5 — 마지막 회차). 지시서 T-P4-002b.md · fix1 ~ fix4 그대로. 리뷰 docs/impl/reviews/T-P4-002b-review.md(재리뷰 4).
- main checkout의 packages dist를 바꾸지 않는다(main에서 tsc -b 금지).

## 원인(조정자 점검)
- 서버 약어 이력(@abbrPrev)을 **개수**로만 자른다. 화면 되돌리기 목록에 없는 저장(이름 다시 계산 제안 · 087 새 항목으로 등)도 한 칸을 쓰므로, 화면에 50개 작업이 남아 있어도 서버는 최초 자동 상태를 버린다.

## 고칠 것
- **TP4002b-R06(높음)** packages/rules/src/dict-batch.ts:321
  - 서버 이력 항목을 **화면 되돌리기 작업과 짝지어** 남긴다. 예: 되돌릴 수 있는 작업(화면이 이력에 넣는 작업)만 이력 항목을 만들고 상한(DICT_BATCH_UNDO_MAX) 계산에 넣는다. 화면 이력에 남지 않는 저장은 서버 이력 칸을 쓰지 않는다.
  - 화면 이력에 없는 저장이 약어 상태를 바꿀 때 되돌리기 결과가 어떻게 되어야 하는지는 **목업 동작(excel-import.html pushUndo · undo)** 그대로 따른다 — 목업이 그 저장을 되돌리지 않으면, 그 앞 작업을 되돌릴 때 복원되는 값도 목업과 같아야 한다. 목업과 다르게 만들어야 하면 멈추고 ask.
  - 같은 규칙을 API · worker · 화면이 함께 쓴다(abbrAfterEdit 그대로 한 곳).
  - 회귀 시험(RED → GREEN): 같은 행 50회 편집 + 화면 이력에 없는 저장 1회(앞 · 중간 · 끝 세 위치) → 50개 모두 되돌림 → 자동 상태 유지 → 분류 수량 → QTY_V91. rules · 통합(API) 둘 다.
- **TP4002b-R07(중간, 같은 파일)** apps/web/test/excel-import-review.test.ts:298 — 시험 태그 BH-excel-import-044 → 045(단언 동작 = 되돌리기 버튼 · 요청 순서).
- 이전 시험 · 단언은 그대로 둔다.

## G1
- typecheck(임시 tsconfig 방법 적기) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/api/test/dict-batch apps/worker apps/web/test/excel-import-review.test.ts apps/web/test/<바꾼 시험>` · 통합 p4-002b 파일.
- 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. 커밋 메시지: 기존 형식 + `opus-5-5 high · 수정 5`.
