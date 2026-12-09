역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, .claude/skills/tdd-workflow/SKILL.md, 재리뷰 4 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F03-rereview4.md, 앞 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F03-fix4.md · T-P2-G6F03-fix4b.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-056-p2-407f-identity-change-cache.md
작업: T-P2-G6F03 수정 5 — **마지막 회차**(이 뒤 남는 막는 실패는 조정자가 결정). 이미 있는 worktree · 브랜치(t-p2-g6f03 · Jake0415/t-p2-g6f03, 마지막 047363c)에서 이어서 — worktree-env.ps1 다시 돌리지 않는다 · db:up · npm install 금지 · main을 받지 않는다.
모델 · effort: claude-opus-5-5 · high (수정 5 — 새 세션)

## 고칠 것 — TPG6F03-R4-01(치명) 한 건
앞 계정이 만든 ‘패널 여는 값’(다시 신청 띠의 문서 번호 · 반려 의견, 변경 대상, 복사 값)이 새 계정 화면에 나오는 길이 둘 남았다.
1. **늦은 다시 신청 응답**(DictionaryPage.tsx 199 부근): 앞 계정에서 시작한 다시 신청 조회가 계정이 바뀐 뒤 끝나면 새 nonce로 `rq`를 넣고, 패널은 그 열기를 ‘지금 계정이 연 것’으로 적는다(RequestPanel.tsx 1424 — 소유자를 렌더 시점 계정으로 기록).
   - 조회를 시작할 때 계정 epoch를 잡고 **응답을 반영하기 전에 같은지 확인**해 다르면 버린다 — 수정 4의 `lateGuard`(request/late.ts)를 그대로 쓴다(조건을 따로 적지 않는다).
2. **남은 `rq`를 다음 계정이 받음**(DictionaryPage.tsx 1006 패널 마운트 조건): 신청 권한이 없는 계정을 거치며 패널이 내려갔다가, 다음 신청 가능 계정에서 상위에 남은 `rq`로 다시 열린다.
   - **여는 값에 ‘만든 계정’을 함께 저장**하고(`rq`를 넣는 모든 곳 — 다시 신청 · [변경 담기] · [복사] · 그 밖), 패널은 렌더 시점 계정이 아니라 **그 값**으로 소유자를 판정한다. 만든 계정 ≠ 지금 계정이면 앞 계정 값(chg · copy · name · redo)을 쓰지 않는다. 계정이 바뀔 때 상위의 `rq`를 비우는 것도 함께 해도 된다(둘 중 하나만으로 끝내지 말 것 — 값에 소유자가 있어야 늦은 길이 막힌다).
- 범위: apps/web/src/pages/dictionary/DictionaryPage.tsx(위 두 곳 · `rq`를 넣는 줄만) · request/RequestPanel.tsx · late.ts + 시험. 그 밖은 건드리지 않는다. 화면 모습 · 글자는 바꾸지 않는다.

## 시험(실패하는 시험 먼저 — RED 확인 → GREEN)
- 상위(DictionaryPage)까지 올려서 확인한다(재리뷰 4 R4-02 — 지금 시험은 소유 여부를 직접 넘겨 필터만 본다).
  - A가 다시 신청을 누름 → 응답 전에 B로 바뀜 → 응답 도착: B 화면에 A의 문서 번호 · 반려 의견 · 띠가 **한 번도** 그려지지 않는다(렌더마다 확인).
  - A가 변경 폼을 연 채 → 사전 조회만 가능한 계정 → 신청 가능한 B: 패널이 A의 값으로 열리지 않는다.
  - 회귀 막이: 같은 계정의 정상 [다시 신청] · [변경 담기] · [복사]는 값이 그대로 들어온다 · 같은 계정으로 /auth/me를 다시 확인해도 입력하던 값이 남는다.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/dict-` · 바꾼 파일 줄 커버리지 80%.
- E2E는 돌리지 않는다(이번 수정은 계정 전환 경로만 — 단위 시험으로 판정).
- 시도는 3번 · 30분 안에서. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(node 스크립트로 여러 곳을 한꺼번에 바꾸지 않는다).

쓰기 범위: apps/web(+ 그 시험). packages/* · 목업 · e2e 금지.
보고 → `worker_done`: 두 길 각각 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
