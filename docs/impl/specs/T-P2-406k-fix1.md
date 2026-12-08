역할: contract
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: 지시서 docs/impl/specs/T-P2-406k.md(160 ~ 175줄 근처 되돌리기 요청 · 변경자 · 멱등 규칙), 리뷰 원문 docs/impl/reviews/T-P2-406k-review.md, docs/arch/05-api-contract.md §1(멱등), apps/api/src/common 쪽 idempotency.interceptor.ts 180 ~ 183줄(읽기만)
작업: T-P2-406k 수정 1 — worktree t-p2-406k(마지막 2e9e365)에서 이어서. 높음 3건(TP2406k-01 ~ 03)을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 막는 실패 3건 모두 채택
- **01**: 되돌리기 요청 `keys`의 하한을 모드별로. `all`은 빈 배열 허용(keys 무시), `pick`은 빈 배열 = VALIDATION_REQUIRED_SELECT, 상한 20000(MAX_KEYS). 조각 스키마로 모드별 하한을 표현하기 어려우면 스키마는 minItems 0 · maxItems 20000으로 두고 `pick` 빈 배열 거부는 설명 + 오류 예시 + domain 검사 함수로 고정한다. 계약 시험에 세 경우를 넣는다.
- **02**: `confirmed` 기준의 변경자 조회 시작 순번(fromSeq)은 **0**(지시서 167줄). 설명 · 예시를 고치고, 이전 버전 확정본 순번이 현재 작업본 순번보다 큰 사례를 시험(또는 조각 예시)으로 고정한다.
- **03**: `replayed` 의미를 공용 멱등 인터셉터 동작과 맞춘다. 같은 Idempotency-Key 재요청 = 인터셉터가 **첫 응답 본문을 그대로** 돌려준다(그러므로 replayed 값도 첫 응답과 같음). `replayed: true`는 **다른 Idempotency-Key로 같은 계획(request_key 같음)을 다시 보내 DB에서 결과를 복구한 경우**에만 쓴다. 지시서 406k가 이와 다르게 정했으면 지시서를 따르고 근거를 보고한다. 두 경로를 조각 설명 · 시험(domain 형 · 계약 시험 수준)으로 구분한다.
- 중간 04 · 05는 followups F-577 · F-578로 보냈다. 고치지 않는다(05는 고친 곳이 같은 파일이면 함께 고쳐도 됨).
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 0015는 아직 main에 없으니 새 마이그레이션을 만들지 않는다(필요하면 0015를 고치고 worktree DB는 -Reset -Seed -TestAccounts).
## 검사(수정 회차)
- npm run typecheck · npm run lint · npm run api:check
- VITEST_MAX_FORKS=2 npx vitest run packages/db packages/domain packages/rules packages/api-client
- checkpoint-restore 통합 파일만 통합 실행
- 커밋 메시지에 ‘수정 1 · opus medium · TP2406k-01 ~ 03’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
