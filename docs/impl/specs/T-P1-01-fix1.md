역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P1-01.md
작업: T-P1-01 수정 1 — 통합 시험이 모두 건너뜀이어도 성공으로 끝나는 경로 막기
난이도: L1
모델 · effort: claude-opus-5-5 · high (수정 1 = effort 한 단계 위)   회차: 수정 1
기준 문서: docs/impl/03-test-plan.md §0-2(건너뜀 · 실행 안 함 = 통과 아님)
범위(쓰기 허용 경로): vitest.integration.config.ts · apps/api/test/integration/** · (필요하면) scripts/integration-verdict.mjs 같은 새 판정 파일과 그 시험 scripts/test/*.test.ts · 루트 package.json의 `test:integration` 스크립트 줄만
의존 · 이어받기: 같은 worktree t-p1-01 · 브랜치 Jake0415/t-p1-01 · 직전 검토 SHA 8625c1d.
- **npm install 금지**(새 의존성 없이 고친다). 이 worktree의 `apps/api/node_modules`는 main을 가리키는 접합이라, worktree에서 설치하면 main의 패키지가 지워진다(2026-12-02 16:27 실제로 일어남 — 조정자가 main에서 복구). 의존성이 꼭 필요하면 멈추고 조정자에게 ask.
권한 영향: 없음
추적 ID: 없음 — 도구 작업

앞 회차(리뷰 — 막는 지적, 채택):
- [TP101-01] 높음 · vitest.integration.config.ts:8 — 통합 시험 파일이 있어도 시험이 **모두 건너뜀(skip · todo · describe.skip · 조건부 skipIf 등)**이면 vitest가 종료 코드 0을 돌려 `npm run test:integration` · `npm run ci`가 통과한다. 시험 계획 §0-2는 건너뜀을 통과로 세지 않는다. `test:integration` 결과는 `trace:test`가 보지 않으므로(후속 F-083) 이 명령 자체가 건너뜀을 실패로 해야 한다.
  고칠 것: 통합 시험 실행에서 **건너뜀 · todo · 실행 안 함이 1건이라도 있으면 0이 아닌 종료 코드**와 한국어 이유(건너뛴 시험 제목 · 파일). 실패 시험 · 시험 0건 · 컨테이너 시작 실패는 지금처럼 실패. 방법 예: 사용자 리포터(`onTestRunEnd`)에서 상태를 세어 `process.exitCode` 설정, 또는 JSON 보고 파일을 읽는 작은 판정 스크립트. 판정은 순수 함수로 뽑아 시험한다(통합 시험 안에서 vitest를 다시 띄우지 않는다 — 재귀 실행 금지).
  - 주의: Docker 없음 경로에서 beforeAll 실패로 개별 시험이 skipped로 찍히는 것은 지금도 실패 종료다 — 그대로 실패여야 한다(이유 문구가 ‘건너뜀’만이 아니라 원래 오류도 보이게).
- 고치지 않음: [TP101-02] 중간(초기화 실패 때 컨테이너 정리) → 후속 F-082. [TP101-03] 낮음(lint 대상에 scripts/**/*.ts · 루트 설정 파일 추가) → 조정자 기각(대상을 넓힌 것은 검사 강화이고 범위 밖 파일 변경이 아님).

완료 기준:
- 회귀 시험 RED → GREEN: 판정 함수 사례 — 모두 통과(성공) · 실패 1 · 건너뜀 1 · todo 1 · 시험 0건 · 파일 오류(beforeAll 실패) — `npm test` 통과 n · 실패 0 · 건너뜀 0 · 판정 파일 줄 커버리지 80%
- 직접 확인(발췌를 보고에, 임시 변경은 되돌리고 커밋하지 않음): ① 통합 시험 하나를 `it.skip`으로 바꾼 상태에서 `npm run test:integration` → 0이 아닌 종료 코드 + 이유 ② 되돌린 뒤 `npm run test:integration` exit 0 ③ `DOCKER_HOST=tcp://127.0.0.1:1 npm run test:integration` → 실패
- `npm run lint` 오류 0 · `npm run build` exit 0 · `npm run ci` exit 0
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-01 --gate G1 --round 1 --model "claude-opus-5-5 · high"` → 요약 두 파일 커밋 · 경로를 보고에
검증 명령: npm run build · npm run lint · npm test · npm run test:integration · npm run ci · npx vitest run --coverage … · npm run trace:test · npm run test:record …
금지: 범위 밖 파일 · npm install · package-lock.json · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`.
Placement: this machine (local), the user named it.
