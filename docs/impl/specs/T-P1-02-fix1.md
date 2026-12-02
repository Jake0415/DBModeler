역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P1-02.md
작업: T-P1-02 수정 1 — 계약 검사(api:check)의 거짓 통과 경로 막기($ref 연쇄 · 오류 예시 상태 계열 · 공개/세션 표시 남용)
난이도: L2
모델 · effort: claude-opus-5-5 · xhigh (수정 1 = effort 한 단계 위)   회차: 수정 1
기준 문서: 원래 지시서 · docs/arch/05-api-contract.md(이 브랜치) · 설계 §6 · 시험 계획 T5
범위(쓰기 허용 경로): `packages/api-client/**` · `docs/arch/05-api-contract.md` · `docs/impl/test-runs/`(이 회차 G1 요약). 루트 package.json · lock은 바꾸지 않는다(새 의존성 없이).
의존 · 이어받기: 같은 worktree t-p1-02 · 브랜치 Jake0415/t-p1-02 · 직전 검토 SHA 35f6843. 이 worktree는 접합을 떼고 설치한 상태 — **다시 npm install/ci 하지 않는다**(필요 없음).
권한 영향: 공개 · 세션 전용 operation을 정하는 규칙을 다룬다(권한표 PERMS 자체는 바꾸지 않는다).
추적 ID: 없음

앞 회차(리뷰 — 막는 지적, 채택):
- [TP102-01] 높음 · contract-check.ts:62 — `$ref`를 한 단계만 푼다: 연쇄 · 순환 · 풀리지 않는 응답/예시 참조는 검사에서 빠지고, Path Item `$ref`의 operation은 모이지 않는다. 고칠 것: 문서 안 참조(`#/…`)를 끝까지 풀기(Path Item · responses · content · examples · schema까지 검사가 보는 곳 모두), **순환 · 풀리지 않는 참조 · 문서 밖 참조(외부 파일 · URL)는 위반**으로 보고. 시험: 2단 연쇄 응답 참조 안의 없는 오류 코드 → 실패 · Path Item 참조 안 operation의 없는 x-perm → 실패 · 순환 → 실패(멈추지 않고) · 없는 대상 → 실패 · 외부 참조 → 실패.
- [TP102-02] 높음 · contract-check.ts:152 — `4XX` · `5XX`(범위 상태) 예시의 오류 코드가 상태 계열과 맞는지 보지 않고, 예시에 `code`가 없거나 문자열이 아니면 빠진다. 고칠 것: 오류 응답 예시마다 `code`가 문자열로 있어야 하고(없으면 위반), 정확한 상태는 같음 · 범위 상태는 같은 계열 · `default`는 4xx/5xx 코드인지 검사. 시험: 각 경우 거부 · 허용.
- [TP102-03] 높음 · 05-api-contract.md:40 — 보호해야 할 operation의 x-perm을 `@public` · `@session`으로 바꿔도 검사가 통과한다(표시만 붙이면 권한 검사를 피함). 고칠 것: ① **공개 · 세션 전용 operation 허용 목록 파일**(예 `packages/api-client/contract/open-operations.json` — operationId · 표시 · 이유 한 줄)을 두고, 목록에 없는 operation이 `@public` · `@session`이면 위반 → 이 목록이 바뀌면 diff로 드러나 리뷰 · 권한 감사가 본다(문서에 ‘목록 변경 = 권한 영향 있음으로 보고’ 규칙) ② 05-api-contract.md에 두 표시를 쓸 조건(공개 = 로그인 전 흐름만 · 세션 = 자기 자신 대상만)과 **02b 완료 기준**에 ‘가드 메타데이터에서 내보낸 x-perm = 문서 x-perm’ 대조 절차(손으로 적지 않음) 명시. 시험: 목록 밖 @public → 실패 · 목록 안 → 통과 · 목록 항목인데 문서에 없는 operation → 경고 또는 실패(어느 쪽인지 근거).
- 고치지 않음(후속): [TP102-04] 중간(본문 읽는 중 끊김 → status 0 아님) → F-101 · [TP102-05] 중간(버전 · 상태 키 형식 검사) → F-102 · [TP102-06] 중간(멱등 키 의무 범위 · 128자 · 페이지 50/200 수치의 설계 근거 없음) → F-103(02c 전 조정자 · 설계 확인) · [TP102-07] 낮음(전이 의존 ^ 표기 설명) → F-104.

완료 기준:
- 회귀 시험 RED → GREEN(위 사례마다, RED 실패 이유 발췌) · `npm test` 통과 n · 실패 0 · 건너뜀 0 · api-client 줄 커버리지 80%
- 직접 확인: fixture `api:check` exit 0 · 연쇄 참조 안 없는 코드 사본 → exit 1 · 목록 밖 @public 사본 → exit 1(사본은 커밋하지 않음, 발췌를 보고에)
- 생성 결정성 · T5(`api:generate` 뒤 `git diff --exit-code packages/api-client`) 유지 · `npm run build` exit 0 · `npm run lint` 오류 0 · `npm run ci` exit 0
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-02 --gate G1 --round 1 --model "claude-opus-5-5 · xhigh"` → 요약 두 파일 커밋 · 경로를 보고에
검증 명령: npm run build · npm run lint · npm test · npm run ci · npm run api:generate · npm run api:check · npx vitest run --coverage … · npm run trace:test · npm run test:record …
금지: 범위 밖 파일 · npm install/ci · 루트 package.json · lock · packages/rules · domain · apps/* · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄` + 허용 목록 파일 내용(지금 fixture 기준).
Placement: this machine (local), the user named it.
