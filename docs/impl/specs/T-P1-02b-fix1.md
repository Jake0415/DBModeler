역할: be
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 원래 지시서 docs/impl/specs/T-P1-02b.md(main에 있음 — worktree에 없으면 `git show main:docs/impl/specs/T-P1-02b.md`)
작업: T-P1-02b 수정 1 — 가드와 내보내기가 같은 읽기 함수 · Nest가 실제 등록한 라우트로 대조 · 감사 목록 id 문자열
난이도: L1
모델 · effort: claude-opus-5-5 · high (L1 수정 1 = effort 한 단계 위)   회차: 수정 1
기준 문서: docs/arch/05-api-contract.md §1(ID는 문자열) · §1-1 · §4-1 1 · 2
범위(쓰기 허용 경로): 원래 지시서와 같음(`apps/api/**` · 루트 package.json 스크립트 줄 · lock(새 의존성 없으면 바뀌지 않아야 함) · docs/impl/test-runs/) — 이번에는 **가드 파일(guards.ts)도 허용**하되 판정 동작은 바꾸지 않는다(읽기 함수 공유만).
의존 · 이어받기: 같은 worktree t-p1-02b · 브랜치 Jake0415/t-p1-02b · 직전 검토 SHA 88cf849. T-P1-04 수정 1(Fable)이 아직 auth 파일을 고치는 중 — 병합 충돌은 조정자가 정리 지시.
권한 영향: 없음(가드 판정 · PERMS 무변경 — 시험으로 증명)
추적 ID: 없음

앞 회차(리뷰 — Sol low, 막는 지적, 채택):
- [TP102b-01] 높음 · apps/api/src/auth/perm-meta.ts:29 — 가드와 내보내기가 메타데이터를 **따로** 해석한다(같은 키 · 같은 호출이지만 다른 함수). 고칠 것: 가드(guards.ts)가 **readPermMeta를 그대로 불러** 판정하게(한 함수 — §4-1 2 ‘같은 읽기 함수’), 판정 결과는 지금과 같아야 한다(가드 판정 시험 그대로 통과 + 사례 추가). `@SessionOnly()` 누락은 ‘권한 표시 없음’으로 **별도 검사**(대조 시험에서 이유 문구 구분 — 가드는 지금처럼 세션으로 판정한다는 사실을 시험 이름 · 주석에 명시). `@Can`이 단일 권한 id만 받는다면 x-perm 배열 경로를 만들지 말고 단일 값으로 고정(배열은 §1-1 OR 판정을 가드가 지원할 때 — 지금은 지원 전이라고 문서 · 시험에 명시), 배열을 남기려면 가드 OR 판정까지 시험.
- [TP102b-02] 높음 · apps/api/src/openapi/routes.ts:38 — 모듈을 손으로 돌며 경로를 조합해, Nest가 실제로 등록하는 라우트(상속 핸들러 · 모듈 경로 · 버전 · 전역 접두어)와 어긋날 수 있다. 고칠 것: 앱을 init(포트 없이)한 뒤 **Fastify에 실제 등록된 라우트 목록**(또는 Nest가 해석한 라우트)과 문서 operation(메서드 + 경로)을 대조 — 등록됐는데 문서에 없음 · 문서에 있는데 등록 안 됨 모두 실패(healthz · readyz · HEAD 자동 라우트 등 제외 규칙은 명시 목록으로). 상속 핸들러가 있는 가짜 컨트롤러 시험 하나.
- [TP102b-03] 높음 · apps/api/src/openapi/schemas.ts:49 — `AuditEvent.id`가 정수로 문서화되고 실제 응답도 숫자. §1은 JSON의 ID를 문자열로 규정. 고칠 것: 감사 목록 응답의 id를 **문자열로 직렬화**하고 스키마도 string(동작 변경은 이 직렬화 하나 — 시험으로). 다른 응답에 숫자 id가 있으면 같은 처리 후 보고.
- 다시 내보내기: 고친 뒤 `npm run api:export` → 커밋 파일 갱신.

완료 기준:
- 회귀 시험 RED → GREEN(01 · 02 · 03 각각 — 변형: 가드 쪽만 다른 키를 읽게 바꾸면 실패 · Fastify에만 있는 라우트를 더하면 실패) · `npm test` 통과 n · 실패 0 · 건너뜀 0 · 바뀐 파일 줄 커버리지 80%
- `npm run lint` 0 · `npm run build` 0 · `npm run ci` 0 · 결정성(api:export 두 번 → git diff --exit-code apps/api/openapi 0) · api:check 남은 위반 = 허용 목록 3건뿐
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-02b --gate G1 --round 1 --model "claude-opus-5-5 · high"` → 요약 두 파일 커밋 · 경로를 보고에
검증 명령: npm run build · npm run lint · npm test · npm run ci · npm run api:export · npm run api:check … · npx vitest run --coverage … · npm run trace:test · npm run test:record …
금지: 범위 밖 파일 · packages/* · 가드 판정 동작 변경 · 세션 동작 변경 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`.
Placement: this machine (local), the user named it.
