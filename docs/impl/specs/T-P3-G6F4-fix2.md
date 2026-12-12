작업: T-P3-G6F4 수정 2 — worktree t-p3-111, 재리뷰 1 대상 b56f3357..ae133aa9
모델 · effort: claude-opus-5-5 · medium   회차: 수정 2
먼저 읽기: 리뷰 docs/impl/reviews/T-P3-G6F4-review.md(재리뷰 1), BH-standardize-069, 목업 app.js 1899 ~ 1901

## 할 일(수정 1 회귀 2건만)
1. G6F4-R1-01(높음) apps/api/src/std-align/std-align-calc.ts:124: 기존 연결이 ‘회원기본’이고 동명 용어 ‘회원’이 있어 T-HAVE가 된 행에서 목록 제안 · [용어 적용]이 기존 연결(회원기본)을 고른다 → 판정에 쓴 용어(회원)의 ID를 제안 · 적용에 쓴다(BH-standardize-069). 단위 또는 통합 시험 RED → GREEN.
2. G6F4-R1-02(높음) e2e/behaviors/req-g6b16-c.spec.ts:541: 사용 중 고객기본 승인 뒤 물리명 불일치 두 사례에 여전히 위반 사유를 기대 — 새 판정(T-HAVE · reason null, 목업 1899 ~ 1901)에 맞춰 기대를 바꾸되 T-HAVE를 실제로 단언한다(약하게 만들지 않음). 그 파일을 --workers=1로 돌려 통과.
- 같은 판정을 기대하는 다른 시험이 있는지 grep으로 찾아 함께 맞춘다(찾은 목록을 보고).
## 검사
typecheck · lint · 바꾼 시험 vitest · 관련 통합 · E2E req-g6b16-c · s18-first-standardize(임시 접합, 끝나면 지움). 명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write. trace:test · test:record 금지.
