역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 수정 1 지시서 docs/impl/specs/T-P2-505b-fix1.md, 재리뷰 1 원문 docs/impl/reviews/T-P2-505b-rereview1.md
작업: T-P2-505b 수정 2 — 같은 worktree · 브랜치(t-p2-505b, 마지막 f1e4af5)에서 이어서. 재리뷰 1(sol medium)의 높음 1건(이번 수정이 만든 회귀).
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정
- **R1-01 채택(높음 · 회귀)** std-align-input.ts:113 — 멱등 지문은 **받은 본문 그대로**(명시한 `phys: ""` 보존) 계산한다. 빈 물리명을 ‘생략’으로 바꾸는 것은 변경값(afterOf 입력)을 만들 때만 한다. 지문을 계산하는 모든 경로(공용 멱등 기록 · 늦은 커밋 조회)가 같은 지문 함수를 쓴다.
- 이 수정 전 빈 값으로 커밋된 요청의 호환은 신경 쓰지 않는다(아직 배포 전 · main 미병합).
- 시험(RED→GREEN): 늦은 커밋 재시도에서 ① 같은 본문(phys "" 포함) → 200 같은 결과 ② phys ""와 phys 생략만 다른 본문 → 409. 단위로도 지문 함수가 둘을 구별함을 확인.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사(수정 회차)
- npm run typecheck · npm run lint · npm run api:check
- `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/std-align`
- `npx vitest run -c vitest.integration.config.ts apps/api/test/integration/std-align.test.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로. 커밋 메시지에 ‘수정 2 · opus medium · TP2505b-R1-01’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
