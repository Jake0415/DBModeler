역할: contract
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 작업 지시서 docs/impl/specs/T-P2-G6F14.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F14-review.md — main 체크아웃에 있다.
작업: T-P2-G6F14 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-g6f14, 마지막 25f6a60)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 치명 01 · 높음 02 · 03 채택, 중간 04 ~ 06은 followups(고치지 않음)
- **01**(치명): `doc: null`(볼 수 없는 문서) 항목은 허용 목록 스키마로 분리한다 — 판정에 필요한 `kind` · `name` · (신규 단어) `abbr`(+ 종류 판정에 꼭 필요한 칸이 더 있으면 근거 줄과 함께)만. 설명 · 코드값 · 의미 · 대상 시스템 · `scopeRaw` 등 내부 칸은 금지(additionalProperties false). 볼 수 있는 문서 항목도 내부 칸(scopeRaw) 금지. 금지 칸이 들어가면 실패하는 조각 시험을 더한다(설계 §13.2 · dict-check.ts 211 · 319).
- **02**: GET은 이름 입력이 없으므로 결재 중 **모든 종류**(단어 · 용어 · 엔터티 용어 · 도메인 · 코드 등)의 반려되지 않은 추가 항목을 싣는다고 조각 설명에 명시하고(기존 빌더 dict-check.ctx.ts 145 · 187의 kind='word' 제한을 GET에는 쓰지 않는다 — BE G6F11 몫이라 조각 설명 · 예시로 고정), 단어 외 항목이 든 예시를 시험에 고정한다.
- **03**: 화면이 open을 checkItem에 넘길 때 **검사 항목과 같은 종류만** 골라야 한다(F-362 · dict-check.ctx.ts 216 · 292). 조각 설명에 규칙을 적고, rules에 순수 도우미(예: `openForKind(open, kind)`)를 두어 FE · BE가 함께 쓰게 한다 — 같은 이름 두 종류가 섞인 사례에서 신청 번호 · 문구까지 시험.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사
- `npm run typecheck` · `npm run lint` · `npm run api:check` · `VITEST_MAX_FORKS=2 npx vitest run packages/api-client packages/rules`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 1 · opus medium · TPG6F14-01 ~ 03’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
