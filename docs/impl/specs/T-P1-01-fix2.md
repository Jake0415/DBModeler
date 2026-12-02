역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P1-01.md, 수정 1 지시서 docs/impl/specs/T-P1-01-fix1.md
작업: T-P1-01 수정 2 — 통합 시험의 예상된 실패(it.fails)를 통과로 세지 않기
난이도: L1
모델 · effort: claude-fable-5-2 · high (수정 2 = Fable high, 계획 §5.4)   회차: 수정 2
기준 문서: docs/impl/03-test-plan.md §0-2(건너뜀 · 예상된 실패 · 실행 안 함은 관문에서 실패)
범위(쓰기 허용 경로): scripts/integration-verdict.mjs · scripts/test/integration-verdict.test.ts · docs/impl/test-runs/(이 회차 G1 요약)
의존 · 이어받기: 같은 worktree t-p1-01 · 브랜치 Jake0415/t-p1-01 · 직전 검토 SHA 0ba787a. **npm install 금지**(안쪽 node_modules가 main 접합 — F-084).
- 참고: 같은 문제를 `scripts/vitest-task-reporter.mjs`(T-P0-03, main에 있음)가 `TestCase.options.fails`로 이미 풀었다 — 그 방식을 따른다(파일은 고치지 않는다).
권한 영향: 없음
추적 ID: 없음 — 도구 작업

앞 회차(재리뷰 1 — 막는 지적, 채택):
- [TP101-04] 높음 · scripts/integration-verdict.mjs:24 — `it.fails`로 표시된 시험이 예상대로 실패하면 vitest가 `passed`로 보고하고, 판정 입력이 `options.fails`를 모으지 않아 통과로 센다. 고칠 것: 판정 입력에 시험마다 fails 표시를 모으고, **예상된 실패가 1건이라도 있으면 실패 종료** + 한국어 이유(제목 · 파일). 회귀 시험: fails 시험이 예상대로 실패(passed + fails) · fails 시험이 뜻밖에 통과(failed) · describe 단위 fails(있으면) · 일반 통과와 섞인 경우.
- 고치지 않음(후속): [TP101-01 남은 부분] `npm run test:integration -- --reporter=default`처럼 리포터를 바꿔 실행하면 판정 리포터가 빠짐 → 조정자 판정 중간(관문 · ci 명령은 인자 없이 고정 실행 — 절차 밖 경로) → F-087.

완료 기준:
- 회귀 시험 RED → GREEN · `npm test` 통과 n · 실패 0 · 건너뜀 0 · integration-verdict.mjs 줄 커버리지 80%
- 직접 확인(발췌를 보고에, 임시 변경은 되돌리고 커밋하지 않음): 통합 시험 하나에 일부러 실패하는 단언을 넣고 `it.fails`로 바꾼 상태에서 `npm run test:integration` → 0이 아닌 종료 코드 + 이유 · 되돌린 뒤 exit 0
- `npm run lint` 오류 0 · `npm run build` exit 0 · `npm run ci` exit 0
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-01 --gate G1 --round 2 --model "claude-fable-5-2 · high"` → 요약 두 파일 커밋 · 경로를 보고에
검증 명령: npm run build · npm run lint · npm test · npm run test:integration · npm run ci · npx vitest run --coverage … · npm run trace:test · npm run test:record …
금지: 범위 밖 파일 · npm install · package.json · lock · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`.
Placement: this machine (local), the user named it.
