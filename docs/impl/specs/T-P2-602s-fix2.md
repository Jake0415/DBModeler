역할: contract
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/specs/T-P2-602s-fix1.md(쓰기 범위 D-057 그대로), 재리뷰 원문 docs/impl/reviews/T-P2-602s-rereview1.md(main 체크아웃 D:/project/DBModeler 경로에서 읽음)
작업: T-P2-602s 수정 2 — worktree t-p2-602s(마지막 d7e87d4)에서 이어서. 재리뷰 1의 높음 2건(TP2602s-R1-01 · R1-02 — 원래 01 · 04의 남은 빈틈)을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정 — 2건 채택
- **R1-01(01)** 연결 신청 항목 조회(API model-check.ctx.ts 107 근처 · worker 같은 조회)에서 **이름 정규화를 기존 항목 변환과 똑같이**(trim 규칙 — 탭 포함) 하고, 종류 · 이름이 맞은 **그 항목의 반려 상태**를 직접 확인한다(after.name 우선이면 반려 확인도 같은 이름 기준). 시험: after.name ≠ name인 반려 항목 → 연결 불인정, 탭으로 둘러싼 after.name의 완료 신청 → 인정.
- **R1-02(04)** 같은 속성 id가 여러 엔터티에 있어도 **각 엔터티의 속성 판정이 그 속성에만** 적용되게 한다 — stdJudgeMap(std-judge.ts 174) · modelCheck 조회(model-check.ts 113)를 (엔터티 id, 속성 id) 기준으로 맞춘다(F-594를 이번에 함께 닫음). 본문 extra를 병합하는 경로에서 같은 id 표시가 다시 들어오지 않게 한다. 방법은 정하고 보고. 시험: 같은 id 두 엔터티(앞 미등록 · 뒤 반려 신청 req 표시) → 앞 속성 W-UNREG 차단 유지 · 신청 422 · 승인 409.
- 중간 R1-03(중복 id일 때 toDdlExtra가 defaultValue까지 빼서 DDL DEFAULT 사라짐)은 같은 파일이라 함께 고친다(표준 표시만 빼고 기본값은 유지). 못 고치면 F-595.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사(수정 회차)
- npm run typecheck · npm run lint · npm run api:check
- `VITEST_MAX_FORKS=2 npx vitest run packages/rules packages/model-doc packages/domain apps/api/test/model-versions apps/worker/test/judge`
- 통합: apps/api/test/integration/model-versions.test.ts · apps/worker/test/integration/judge.test.ts 파일만
- 커밋 메시지에 ‘수정 2 · opus medium · TP2602s-R1-01 · 02’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 · R1-02 방법 → worker_done.
