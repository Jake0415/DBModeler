역할: contract
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 재리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F14-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F14-fix1.md — main 체크아웃에 있다.
작업: T-P2-G6F14 수정 2 — 같은 worktree · 브랜치(Jake0415/t-p2-g6f14, 마지막 eeab0b1)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정 — TPG6F14-R1-01(치명, 01이 덜 고쳐짐) 1건만 채택
- **R1-01**: 숨긴 항목(doc null) 스키마가 `kind: word`일 때만 `abbr`를 허용하게 한다(예: kind별 oneOf/if-then — 단어 = kind · name · abbr?, 그 밖 = kind · name만, additionalProperties false). 단어가 아닌 종류(용어 · 엔터티 용어 · 도메인 · 코드 · 분류)의 숨긴 항목에 abbr가 있으면 **거부**되는 조각 시험(ajv)과 생성 형 시험을 더한다. 200 예시도 이에 맞춘다.
- R1-02(서버 openFor → rules openForKind 교체)는 BE G6F11 몫 · R1-03(class 예시)은 followups — 고치지 않는다.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사
- `npm run typecheck` · `npm run lint` · `npm run api:check` · `VITEST_MAX_FORKS=2 npx vitest run packages/api-client packages/rules`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 2 · opus medium · TPG6F14-R1-01’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
