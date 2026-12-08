역할: contract
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 지시서 docs/impl/specs/T-P2-602s-fix2.md, 결정 D-057, 리뷰 docs/impl/reviews/T-P2-602s-rereview2.md(main 체크아웃 D:/project/DBModeler에서 읽음)
작업: T-P2-602s 수정 3 — worktree t-p2-602s(마지막 ae23423)에서 이어서. 재리뷰 2의 높음 1건(TP2602s-R2-01 — 수정 2가 만든 회귀)만 고친다. **새 작업자**(앞 회차 맥락 없음).
모델 · effort: claude-opus-5-5 · **high** (수정 3)
## 조정자 원인 점검(수정 3 규칙)
- 사양 · 계약 · 크기 · 환경 · 의견 충돌이 아니다. R1-01 ~ 03은 고침 확인됐고, 수정 2의 새 byEnt 조회가 일반 객체를 써서 생긴 회귀 하나다. 엔터티 id는 클라이언트 문서에서 오므로 `__proto__` · `constructor` 같은 id는 판정 섞임에 더해 **프로토타입 오염**(서버 판정 우회)이 될 수 있다 — 보안 문제로 본다.
## 할 일
- packages/rules/src/std-judge.ts 182 byEnt(엔터티 → 속성 → 판정)와 이를 읽는 model-check.ts 114, 같은 패턴의 기존 attr 키 맵까지 두 단계 모두 `Map`(또는 `Object.create(null)` + hasOwn 조회)으로 바꾼다. 형이 바뀌면 apps/api · apps/worker 사용처를 함께 맞춘다(같은 브랜치 — D-057 범위).
- 시험(RED 먼저): 엔터티 id `__proto__` · `constructor` · `toString`, 속성 id `__proto__`에서 판정이 엔터티별로 분리되고 Object.prototype이 바뀌지 않음(단위), 같은 경계값 문서의 확정 신청이 막음을 유지(통합 1건).
- 고친 곳 밖으로 넓히지 않는다.
## 검사(수정 회차)
- npm run typecheck · npm run lint · npm run api:check
- `VITEST_MAX_FORKS=2 npx vitest run packages/rules packages/model-doc apps/api/test/model-versions apps/worker/test`
- 통합: `npx vitest run -c vitest.integration.config.ts apps/api/test/integration/model-versions.test.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(이어 붙인 node -e · heredoc 명령은 거부됨).
- 커밋 메시지에 ‘수정 3 · opus high · TP2602s-R2-01’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
