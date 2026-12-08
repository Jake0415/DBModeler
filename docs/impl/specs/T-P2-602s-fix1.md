역할: contract
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, .claude/skills/tdd-workflow/SKILL.md, 결정 docs/impl/decisions/D-057-p2-602s-review-scope.md · D-050, 지시서 docs/impl/specs/T-P2-602s.md, 리뷰 원문 docs/impl/reviews/T-P2-602s-review.md(모두 main 체크아웃 D:/project/DBModeler 경로에서 읽음)
작업: T-P2-602s 수정 1 — worktree t-p2-602s(브랜치 Jake0415/t-p2-602s, 마지막 09532f6)에서 이어서. 리뷰 높음 5건(TP2602s-01 ~ 05)을 고친다. 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1` 로 환경을 맞춘다(db:up · npm install 금지).
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 쓰기 범위(D-057 — 이번 한 번)
- packages/rules · packages/model-doc · packages/domain, 그리고 602s가 바꾼 apps/api · apps/worker 파일과 그 시험. 잠금 파일 · 마이그레이션 · 목업 금지.
## 조정자 판정 — 막는 실패 5건 채택(규칙은 D-057 ‘고칠 규칙’)
- **01** req 연결은 실제 사전 신청 문서 + 같은 이름 · 종류 용어 항목이 있을 때만. 잘못된 연결이 신청 · 승인 재검사에서 막히는 회귀 시험. 용어 항목 없는 결재 문서로 통과를 단언하던 API 통합 시험은 고친다.
- **02** ex는 공백을 뺀 사유가 있을 때만.
- **03** ok는 살아 있는 같은 이름 용어(문서 term이 있으면 그 id의 용어)일 때만. API · worker가 같은 규칙.
- **04** 엔터티 간 속성 표시가 섞이지 않게(방법은 정하고 보고). 같은 속성 id 두 엔터티 시험.
- **05** JUDGE_RULES_VER = 2 · 이전 판 fresh 투영 재구축을 DB에서 단언.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양 · 목업과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
## 검사(수정 회차)
- npm run typecheck · npm run lint · npm run api:check
- `VITEST_MAX_FORKS=2 npx vitest run packages/rules packages/model-doc packages/domain apps/api/test/model-versions apps/worker/test/judge`
- 통합: apps/api/test/integration/model-versions.test.ts · apps/worker/test/integration/judge.test.ts 파일만
- 커밋 메시지에 ‘수정 1 · opus medium · TP2602s-01 ~ 05’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 · 04 방법 → worker_done.
