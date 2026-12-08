역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 작업 지시서 docs/impl/specs/T-P2-505b.md, 리뷰 원문 docs/impl/reviews/T-P2-505b-review.md
작업: T-P2-505b 수정 1 — 같은 worktree · 브랜치(t-p2-505b, 마지막 9245438)에서 이어서. 리뷰(sol medium)의 높음 2건 + 같은 함수의 중간 2건.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정
- **01 채택(높음)** service.ts:215 — 결과 불명(409) 뒤 늦게 도착한 커밋을 같은 키 재시도가 찾아 200을 줄 때도 머리 stale 표시(markApplied 경로)를 거친다. 적용 성공 응답이 나가는 **모든 경로**가 같은 표시 함수 하나를 지나게 한다.
- **02 채택(높음)** calc.ts:124 — 빈 제안은 **미등록 단어 행(W-UNREG 계열 · st unreg)에만**. 엔터티 T-WAIT(진행 중 용어 신청 문서 기다림)은 목업 standardize.html 156줄대로 제안 이름 · 진행 중 문서를 유지한다. 약어 없는 조각이 있어 물리명을 만들 수 없는 행은 **물리명만** 비우고(한글 물리명 금지는 그대로), 적용 입력에서 물리명이 비면 afterOf가 기존 물리명을 유지하게 한다 — 그 행을 고른다고 미리보기 전체가 400이 되지 않아야 한다(std-align-input.ts:108 검증과 맞춤 — 검증을 넓혀야 하면 name 필수 · phys 선택처럼 최소로).
- **03 함께 고침(중간, 01과 같은 함수)** 잠금 순서를 502와 같게 버전 → 머리로(notify.ts:53).
- **04 함께 고침(중간, 01 시험과 같은 곳)** 적용 순번을 실제로 저장한 뒤 ‘그 순번보다 뒤처진 머리 → stale’ · ‘이미 그 순번을 반영한 머리(502가 먼저 지음) → fresh 유지’를 각각 단언한다.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck · npm run lint · npm run api:check
- `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/std-align`
- `npx vitest run -c vitest.integration.config.ts apps/api/test/integration/std-align.test.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 1 · opus medium · TP2505b-01 · 02 · 03 · 04’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
