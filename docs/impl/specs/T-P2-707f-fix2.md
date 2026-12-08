역할: collab
> 시험 층 규칙 6 우선 — trace:test · test:record 하지 않음.
먼저 읽기: 재리뷰 원문 docs/impl/reviews/T-P2-707f-rereview1.md, 수정 1 지시서 docs/impl/specs/T-P2-707f-fix1.md
작업: T-P2-707f 수정 2 — 같은 worktree · 브랜치에서 이어서. 재리뷰 1: 이전 지적 01 ~ 04 모두 고쳐짐. 이번 수정이 만든 회귀(높음) 1건만 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정
- **R1-01(높음, 회귀 — 채택)** apps/collab/src/batch/kinds/import-excel.ts:86 — keepBack이 함께 되살리는 **기존 자식 FK 속성 id**도 동시 편집 검사 watch에 `attr`로 넣는다(import-build.ts:256이 del을 걷는 속성). 기준 순번 뒤 그 속성만 동료가 편집하면 409 plan_changed(review에 그 속성)가 돌아오는지 통합 시험으로 단언(§13.1).
- R1-02(중간 — 음성 시험 조건 분리)는 같은 시험 파일이라 여유가 있으면 반대쪽 삭제 · grp 불일치 · FK 선점을 각각 독립 사례로 나눈다(하지 못하면 보고만 — followup).
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사(고친 범위만)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run packages/model-doc apps/collab`
- 통합: batch.import 파일만
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 2 · opus medium · TP2707f-R1-01’.
보고: 고침 / 안 고침 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
