역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P1-03b.md · 수정 1 지시서 docs/impl/specs/T-P1-03b-fix1.md
작업: T-P1-03b 수정 2 — DB 오류 로그에서 주소 쿼리의 `password` 값까지 가리기
난이도: L2
모델 · effort: claude-fable-5-2 · high (계획 §5.4 L1 · L2 수정 2 = Fable · high)   회차: 수정 2
기준 문서: docs/arch/01-backend-architecture-v1.md §13.5 · §13.6(보안 — 비밀 값 로그 금지) · 설치된 `pg-connection-string`의 연결 옵션 처리
범위(쓰기 허용 경로): packages/db/src/index.ts · packages/db/src/scripts/**(필요할 때만) · packages/db/test/** · docs/impl/test-runs/(이 회차 G1 요약)
의존 · 이어받기: 같은 worktree t-p1-03b · 브랜치 Jake0415/t-p1-03b · 직전 검토 SHA 29a00e8. **npm install 금지**.
권한 영향: 없음
추적 ID: 없음

앞 회차(재리뷰 1 — 막는 지적, 채택):
- [TP103b-04] 높음(미해결) · packages/db/src/index.ts:35 — `pg`는 주소 쿼리의 `password`(그리고 같은 방식으로 읽는 비밀 매개변수)를 연결 비밀번호로 쓴다. `formatDbError`는 사용자 정보 칸 비밀번호만 가려서, 오류 메시지 · detail · 스택 · 원인 사슬에 주소가 들어가면 쿼리의 비밀번호가 남는다.
  고칠 것: 로그용 주소 표기에서 `password` 쿼리 값(및 `pg-connection-string`이 비밀로 읽는 다른 키 — 예: sslpassword · sslkey 경로 같은 값이 있으면 확인해 목록화)을 `***`로. 오류 본문(message · detail · hint · stack · cause)에 따로 들어간 비밀번호 글자도 가림(사용자 정보 · 쿼리 두 출처 모두). 
  회귀 시험(RED 먼저): `postgres://u@h:5432/db?password=SECRET-Q` · `?sslmode=require&password=SECRET-Q` · 사용자 정보와 쿼리 둘 다 · 오류 메시지에 주소 원문이 들어간 경우 · cause 사슬 안 — 출력에 `SECRET-Q` 없음. 형식이 틀린 주소 경로(수정 1) 회귀 유지.
- 고치지 않음(후속): [TP103b-09] 중간 — 재귀 복사에서 JSON 자체 속성 `__proto__`가 빠짐 → F-109.

완료 기준:
- 회귀 시험 RED → GREEN · `npm test` 통과 n · 실패 0 · 건너뜀 0 · 바뀐 파일 줄 커버리지 80%
- `npm run lint` 오류 0 · `npm run build` exit 0 · db 통합 시험(`npm run test:integration` 중 packages/db) 통과
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-03b --gate G1 --round 2 --model "claude-fable-5-2 · high"` → 요약 두 파일 커밋 · 경로를 보고에
- 0001 SQL은 바꾸지 않는다(바뀌면 멈추고 ask)
검증 명령: npm run build · npm run lint · npm test · npm run test:integration · npx vitest run --coverage … · npm run trace:test · npm run test:record …
금지: 범위 밖 파일 · npm install · 루트 package.json · lock · 마이그레이션 · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`.
Placement: this machine (local), the user named it.
