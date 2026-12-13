# T-P4-002b 수정 3 — 재리뷰 2 높음 3(원인 점검 · high)



- worktree t-p3-101, 이 작업 브랜치 그대로(main 다시 합치지 않음). 역할 BE+FE. 모델 claude-opus-5-5 · **high**(수정 3). 지시서 docs/impl/specs/T-P4-002b.md · fix1 · fix2 그대로. 리뷰 docs/impl/reviews/T-P4-002b-review.md(재리뷰 2).
- main checkout의 packages dist를 바꾸지 않는다(main에서 tsc -b 금지).

## 원인 점검(조정자)
- 수정 2는 자동 약어 여부를 **‘사람이 넣음’ 표시(fixed '@abbr')**로 기록했다. 그래서 표시가 없는 경우가 모두 ‘자동’이 된다. 표시 없는 옛 행(R03)과 실행 취소로 이전 값을 다시 보낸 행(R05)이 그렇게 잘못 취급된다.
- 방향을 뒤집는다. **자동 표시(@abbrAuto)가 있을 때만** 분류가 바뀌면 약어를 다시 계산한다.
  - 표시가 없으면(옛 행 · 사람이 넣은 값) 약어를 그대로 둔다.
  - 처음 판정 · 분류 변경 때 서버가 약어를 계산해 넣은 경우에만 표시를 붙인다.
  - 사람이 칸을 고치면 표시를 뗀다.
- **실행 취소는 값과 함께 편집 전 표시 상태를 되돌린다.** 서버가 행의 직전 상태(값 + 표시)를 보관해 undo에서 함께 복원한다. 화면이 표시를 알 필요는 없게 한다.
- 한 규칙(rules 순수 함수 하나 — `abbrAfterEdit(prev, edit)` 같은 것)을 API · worker가 같이 쓴다. 판정 조합 표 시험으로 고정한다.

## 고칠 것
- **TP4002b-R03(일부)** apps/worker/src/jobs/dict-batch.ts:359 · API — 위 원인대로 바꾼다.
  - 시험: 표시 없는 옛 행의 NAME_V91 → 다시 검증 · 분류 변경 뒤에도 유지.
  - 시험: 자동 NM_V91 → 분류를 수량으로 → QTY_V91.
  - 시험: 사람이 자동값과 같은 문자열 입력 → 유지.
- **TP4002b-R05(회귀)** apps/api/src/dict-batch/dict-batch.service.ts:281
  - 시험: 자동 NM_V91 → NAME_V91로 편집 → 실행 취소 → 분류 수량 → QTY_V91.
  - 시험: 사람 값 → 다른 사람 값 → 실행 취소 → 분류 변경 → 사람 값 유지.
- **TP4002b-R04(일부)** e2e/behaviors/p4-008-excel-import.spec.ts:501 — `[^·]+` 같은 느슨한 패턴을 없앤다. 각 항목의 사유에 **상대 항목 이름과 약어 중복 문구**까지 행 사양(docs/impl/trace/behaviors/excel-import.json:1232) 그대로 단언한다.
- 내부 표시는 응답 · 보정본에 나가지 않게 한다(dictFixedCells 그대로).
- 이전 시험 · 단언은 그대로 둔다.

## G1
- typecheck(임시 tsconfig 방법 적기) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/api/test/dict-batch apps/worker` · 통합 p4-002b 파일 · RED → GREEN.
- E2E는 여유 메모리 5GB 이상일 때만 하나씩 `--workers=1`. 못 돌리면 그렇다고 적는다.
- 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. 커밋 메시지: 기존 형식 + `opus-5-5 high · 수정 3`.
