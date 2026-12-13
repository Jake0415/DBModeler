# T-P4-002b 수정 4 — 재리뷰 3 높음 1(되돌리기 이력 개수)



- worktree t-p3-101, 이 작업 브랜치 그대로(main 다시 합치지 않음). 역할 BE+FE. 모델 claude-opus-5-5 · **high**(수정 4). 지시서 docs/impl/specs/T-P4-002b.md · fix1 ~ fix3 그대로. 리뷰 docs/impl/reviews/T-P4-002b-review.md(재리뷰 3).
- main checkout의 packages dist를 바꾸지 않는다(main에서 tsc -b 금지).

## 고칠 것
- **TP4002b-R06(높음)** packages/rules/src/dict-batch.ts:319 — 서버의 약어 편집 전 상태 이력(@abbrPrev)이 20개인데 화면은 최근 50개 작업을 되돌린다(목업 excel-import.html:705).
  - 화면이 되돌릴 수 있는 범위의 편집 전 상태를 모두 복원하도록 서버 보관 개수를 화면 되돌리기 상한과 **같은 상수 하나**로 맞춘다. 화면 · 서버가 같은 값을 쓰게 rules에 두고, 화면 쪽 50도 그 상수를 쓰게 한다.
  - 상한을 넘어 오래된 이력이 빠질 때는 화면도 그 작업을 되돌릴 수 없어야 한다.
  - 시험(RED → GREEN): 자동 NM_V91 행을 21번 · 50번 고친 뒤 모두 되돌림 → 자동 상태 유지 → 분류 수량 → QTY_V91. 51번째는 화면 되돌리기 목록에서도 빠짐.
- 이전 시험 · 단언은 그대로 둔다.

## G1
- typecheck(임시 tsconfig 방법 적기) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/api/test/dict-batch apps/worker apps/web/test/<바꾼 시험>` · 통합 p4-002b 파일.
- 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. 커밋 메시지: 기존 형식 + `opus-5-5 high · 수정 4`.
