역할: contract(packages 두 파일 허락) + qa
작업: T-P3-G6F4 수정 1 — worktree t-p3-111, 리뷰 대상 8cd9800f..b56f3357
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
먼저 읽기: 리뷰 docs/impl/reviews/T-P3-G6F4-review.md, docs/ux/resolution-dictionary.md Q3, apps/api/src/std-align/context.ts 175 ~ 182, 목업 app.js 1899 ~ 1901, 05-api-contract.md 211, D-057 05 항목
허락: packages/rules/src/std-judge.ts · packages/domain/src/std-align.ts(JUDGE_RULES_VER만) + 그 시험. 새 export 금지. 그 밖 packages/** 는 ask.

## 할 일
1. G6F4-01(높음) std-judge.ts:161: 열린 엔터티 용어 신청 판정에 시스템 필터가 없어, 다른 시스템 전용 신청만 있어도 T-WAIT. 문서 연결 단계 waitItems와 같은 시스템 필터(사전 적용 범위 규칙)를 투영 · 원본 재판정에 쓴다. ‘타 시스템 전용 신청만 → E-NAME 유지’ 단위 시험(RED → GREEN).
2. G6F4-02(높음) std-judge.ts:161: 연결 용어 물리명 ≠ 테이블명(P-RULE) 행에도 목업 1899 ~ 1901 순서(사전 사용 중 용어 → 열린 신청)를 적용. 물리명 자체의 검수 기준 위반은 그대로. 단위 시험.
3. G6F4-03(높음) std-align.ts:40 JUDGE_RULES_VER 6 → 7. 기존 투영이 다시 구축되는지 통합 또는 단위 시험으로 확인(RED → GREEN).
## 검사
typecheck · lint · VITEST_MAX_FORKS=2 npx vitest run packages/rules packages/domain apps/api/test/std-align(있는 것) · DB · API 영향이면 관련 통합 시험 · E2E s18-first-standardize(임시 접합 방식, 끝나면 지움). 명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write. 다른 작업 브랜치를 합치지 않는다. trace:test · test:record 금지.
