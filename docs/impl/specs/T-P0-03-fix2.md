역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P0-03.md, 수정 1 지시서 docs/impl/specs/T-P0-03-fix1.md
작업: T-P0-03 수정 2 — 예상된 실패(fails)를 실행 사실로 판정(실행 리포터)
난이도: L2 — 같은 지적이 두 번 막혀 모델만 상향(계획 §5.4)
모델 · effort: claude-fable-5-2 · high (수정 2 = Fable high)   회차: 수정 2
기준 문서: docs/impl/03-test-plan.md §0-2 · §0-8 · §2 G6 ⑤ · 원래 지시서 할 일 1 · 5
범위(쓰기 허용 경로): scripts/trace-check.mjs · scripts/trace-lib.mjs · scripts/trace-test.mjs · 새 리포터 파일(scripts/ 아래, 예: scripts/vitest-task-reporter.mjs) · scripts/test/trace-check.test.ts(및 리포터 시험 새 파일)
의존 · 이어받기: 같은 worktree t-p0-03 · 브랜치 Jake0415/t-p0-03 · 직전 검토 SHA e7edb0d.
- **먼저 main을 이 브랜치에 합친다**: `git merge --no-ff origin/main`(main 14cf645 — T-P0-05 시험 결과 기록 · T-P0-06 환경이 병합됨). 충돌이 나면 멈추고 보고. 합친 뒤 `npm run build` · `npm test` 통과 확인(루트 node_modules는 main과 공유 — allure 패키지는 main에 이미 설치됨, npm install 하지 않는다).
- T-P0-05가 바꾼 trace-test.mjs: vitest 실행에 Allure 리포터(scripts/allure-vitest-reporter.mjs)를 인자로 붙인다. 그 연결과 T-P0-01 러너 판정(trace-runner.mjs · meta `runners` · `runnerResults` · `runnersOk`)은 그대로 두고 리포터를 하나 더 붙인다. 일반 `npm test`(vitest.config.ts)에는 붙이지 않는다.
권한 영향: 없음
추적 ID: 없음 — 도구 작업

앞 회차(재리뷰 1 — 막는 지적, 채택):
- [TP003-01] 미해결 + 새 높음 [TP003-04] 별칭 `import { it as check } from 'vitest'`의 `check.fails(...)` 놓침 · [TP003-05] 같은 줄 `const q = n++ / 2; it.fails('…')`의 `/`를 정규식으로 오인해 선언 놓침 · [TP003-06] `` it.fails(`${'[BH-home-001]'.length} …`) ``의 보간식 원문 ID를 태그로 오인해 ‘제목 확인 불가’를 건너뜀. 모두 **시험 파일 글을 정적으로 읽어 예상된 실패를 찾는 방식**의 거짓 통과 경로다.
- **조정자 방향(바꿈)**: 예상된 실패를 **실행 사실로** 판정한다. vitest가 시험을 돌릴 때 각 시험의 모드 · 옵션(fails 여부 · 건너뜀 · todo)과 결과 · 위치를 받는 **사용자 리포터**를 만들어 `trace:test` 실행 폴더에 JSON으로 남기고(예: `vitest-tasks.json`), trace-check는 그 파일로 태그 없는 시험 · 행 태그 시험 모두의 예상된 실패를 판정한다.
  - vitest 5.1.2 리포터 API에서 시험의 fails 표시를 실제로 얻을 수 있는지 **먼저 확인**한다(예: `onTestCaseResult(testCase)`의 `testCase.options` · `testCase.task.fails` 등 — 실제 설치된 vitest 소스 · 타입으로 확인하고 보고에 근거). 얻을 수 없으면 멈추고 보고(대체안을 마음대로 고르지 않는다).
  - 리포터 결과가 없거나 읽을 수 없는데 vitest가 돌았으면 end 관문 실패(판정할 수 없음 = 통과 아님, 시험 계획 §0-2).
  - 정적 수집은 **보조**로만: 실행 사실이 없는 것을 통과로 만드는 데 쓰지 않는다. 정적 수집을 남길지 줄일지는 판단해 보고하되, 정적 수집의 놓침이 관문 통과로 이어지는 경로가 남지 않아야 한다. 행 태그 집계(nonPassingTags)도 실행 사실이 있으면 그것을 우선한다.
  - Playwright 쪽은 이미 실행 결과(`expectedStatus`)로 판정하므로 그대로.
  - 리포터에서 시험 위치(파일 · 줄)도 얻을 수 있으면 함께 기록해도 된다 — 그러면 후속 F-068(같은 파일 다른 describe의 같은 제목을 한 건으로 셈)도 위치 키로 풀 수 있다(이번에 하면 보고에 적는다, 필수 아님).
- 이번에 고치지 않는 것: [TP003-03] → F-068(위 선택 사항 제외).

완료 기준:
- 회귀 시험 RED → GREEN: 재리뷰가 든 세 사례(별칭 · 같은 줄 나눗셈 · 보간 ID)와 변수 제목 it.fails를 **실제 vitest 실행 + 리포터 결과**로 판정하는 사례(시험 안에서 vitest를 다시 띄우지 말고 — 재귀 실행 금지 — 리포터의 순수 변환 함수와 기록 파일 형식으로 시험, 실제 실행은 직접 확인으로) · 리포터 결과 없음 = end 실패 · 태그 있는 fails · `npm test` 통과 n · 실패 0 · 건너뜀 0 · 판정 · 리포터 변환 함수 파일 줄 커버리지 80% 이상
- 직접 확인(발췌를 보고에, 임시 파일 · 실행 폴더는 지움): 임시 시험 파일에 세 사례 + 변수 제목 it.fails를 넣고 `npm run trace:test -- --allow-dirty` → 실행 폴더의 리포터 JSON에 네 시험이 fails로 기록 → `npm run trace:check -- --phase P1 --gate end`가 네 시험 모두를 ‘예상된 실패’로 든다
- `npm run trace:check -- --phase P1 --gate start` 통과(지금과 같음) · `--gate end --report` 보고 항목 확인(coverage.md 커밋 안 함)
- 이 회차 G1 요약(T-P0-05 병합 뒤라 필수): 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P0-03 --gate G1 --round 2 --model "claude-fable-5-2 · high"` → 요약 두 파일 커밋 · 경로를 보고에(--index는 조정자가 main에서)
- `npm run build` exit 0
검증 명령: npm run build · npm test · npx vitest run --coverage … · npm run trace:test · npm run test:record … · npm run trace:check -- --phase P1 --gate start · … --gate end --report. lint = 없음(T-P1-01 전).
금지: 범위 밖 파일 · vitest.config.ts · package.json · lock · coverage.md · assign.json · requirements.json 커밋 · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄` + 리포터 기록 형식(필드) + vitest API 근거(파일 · 줄).
Placement: this machine (local), the user named it.
