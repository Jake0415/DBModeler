역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P1-02.md · 수정 1 지시서 docs/impl/specs/T-P1-02-fix1.md
작업: T-P1-02 수정 2 — 참조 연쇄의 모든 Path Item 검사 · 하위 스키마를 거치는 순환 잡기
난이도: L2
모델 · effort: claude-fable-5-2 · high (계획 §5.4 L1 · L2 수정 2 = Fable · high)   회차: 수정 2
기준 문서: docs/arch/05-api-contract.md §1(참조 규칙) · §3 C11 · C12
범위(쓰기 허용 경로): `packages/api-client/**` · `docs/arch/05-api-contract.md`(규칙 문구가 바뀔 때만) · `docs/impl/test-runs/`(이 회차 G1 요약). 루트 package.json · lock은 바꾸지 않는다.
의존 · 이어받기: 같은 worktree t-p1-02 · 브랜치 Jake0415/t-p1-02 · 직전 검토 SHA 0c1a4e1. **다시 npm install/ci 하지 않는다**.
권한 영향: 없음(검사 강화만 — 허용 목록 내용은 바꾸지 않는다)
추적 ID: 없음

앞 회차(재리뷰 1 — 막는 지적, 채택):
- [TP102-04] 높음 · contract-check.ts:146 — Path Item 참조 연쇄에서 시작과 끝만 확인해, **가운데** Path Item에 `$ref`와 메서드가 함께 있어도 통과(C12).
  고칠 것: 연쇄의 **모든** Path Item에서 `$ref` + 메서드(및 그 밖의 형제 키 — 규칙이 막는 것) 병기를 위반으로. 회귀 시험: 3단 연쇄 가운데 병기 · 끝 병기 · 시작 병기 각각 실패.
- [TP102-05] 높음 · contract-check.ts:98 — 스키마 하위 속성(properties · items · allOf/oneOf/anyOf · additionalProperties 등)이 상위 스키마를 다시 참조하는 순환을 놓침(§1 · C11).
  고칠 것: 참조 대상의 하위 스키마까지 **방문 중 경로**를 추적해 순환을 이유와 함께 실패로(무한 반복 없음). 규칙이 재귀 스키마(예: 트리 노드)를 허용해야 하는지 05 문서를 확인 — 허용해야 하면 ‘순환은 실패’가 아니라 ‘검사가 멈추지 않고 끝남 + 허용 여부를 규칙대로’로 맞추고 문서에 한 줄. 회귀 시험: properties 경유 · items 경유 · allOf 경유 · 두 스키마가 서로 참조.
- 고치지 않음(후속): [TP102-06] 중간 — 공개 · 세션 operation의 메서드 · 경로를 바꿔도 목록 변경 없이 통과 → F-114(02b 전에 처리) · [TP102-07] 중간 — 목록 변경 = ‘권한 영향 있음’ 보고를 제출 관문에서 강제하지 않음 → F-115. 수정 1의 TP102-01 미해결 판정은 위 04 · 05로 대신한다.

완료 기준:
- 회귀 시험 RED → GREEN · `npm test` 통과 n · 실패 0 · 건너뜀 0 · 바뀐 파일 줄 커버리지 80%
- `npm run lint` 오류 0 · `npm run build` exit 0 · `npm run ci` exit 0 · 직접 확인: fixture `api:check` exit 0 · 가운데 병기 사본 · 하위 순환 사본 exit 1(사본은 커밋하지 않음) · 생성 결정성(커밋 뒤 깨끗한 트리 `api:generate` → `git diff --exit-code packages/api-client`)
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-02 --gate G1 --round 2 --model "claude-fable-5-2 · high"` → 요약 두 파일 커밋 · 경로를 보고에
검증 명령: npm run build · npm run lint · npm test · npm run ci · npx vitest run --coverage … · npm run trace:test · npm run test:record …
금지: 범위 밖 파일 · npm install · 루트 package.json · lock · open-operations.json 내용 변경 · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`.
Placement: this machine (local), the user named it.
