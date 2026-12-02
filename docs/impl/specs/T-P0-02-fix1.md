역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P0-02.md
작업: T-P0-02 수정 1 — 목업 목록 git 조회 실패 시 조용한 폴더 순회 금지
난이도: L2
모델 · effort: claude-opus-5-5 · xhigh (수정 1 = effort 한 단계 상향)   회차: 수정 1
기준 문서: docs/impl/03-test-plan.md §0-5 · §8 · docs/impl/00-orchestration-plan.md §15(지문 일치) · 원래 지시서 할 일 1
범위(쓰기 허용 경로): scripts/trace-lib.mjs · scripts/test/trace-lib.test.ts (그 밖은 원래 지시서와 같음 — requirements.json은 지문이 바뀔 때만 trace:extract로)
의존 · 이어받기: 같은 worktree t-p0-02 · 브랜치 Jake0415/t-p0-02 · 직전 검토 SHA 6a17f93. main에는 그 뒤 T-P0-01이 병합됐다(ba7d1a9) — 이 수정에서 main을 합치지 않는다(조정자가 병합 때 처리).
권한 영향: 없음
추적 ID: 없음 — 도구 작업

앞 회차(막는 지적 — 리뷰 Sol medium, 채택):
- [TP002-01] 높음 · scripts/trace-lib.mjs:42 — git 목록 조회(`git ls-files -co --exclude-standard`)가 실패하면 오류를 숨기고 폴더 순회로 바뀐다. 그때 git이 무시하는 임시 파일도 지문에 들어가 목업이 그대로여도 관문이 ‘추적표가 오래됨’으로 판정하거나, 반대로 순회 경로에서 만든 지문이 저장돼 정상 경로와 어긋날 수 있다. 근거: 원래 지시서 할 일 1(파일 선택 기준) · 시험 계획 §0-5 · §8 · 계획 §15.
- 고칠 것: 저장소(.git이 있는 root)에서 git 목록 조회가 실패하면 원인(명령 · 종료 코드 · stderr 앞부분)을 한국어로 보여 주고 **지문 계산을 실패시킨다**(예외 → trace-extract · trace-check · trace-test가 0이 아닌 종료). 폴더 순회 대체는 git 저장소가 아닌 기준 폴더(시험용 fixture)에서만 허용하거나 없앤다 — 어느 쪽이든 이유를 적는다.
- 회귀 시험: git 실패(예: 저장소인데 git 실행 실패를 흉내 — 실행 함수를 주입 · 잘못된 git 디렉터리 등) 때 무시 대상 파일이 든 지문을 만들지 않고 실패하는 사례 · 정상 git 경로는 그대로 · 저장소가 아닌 fixture 경로 처리.

완료 기준: 회귀 시험 RED → GREEN · `npm test` 통과 n · 실패 0 · 건너뜀 0 · trace-lib.mjs 줄 커버리지 80% 이상 · `npm run build` exit 0(이 worktree의 apps/api/node_modules는 조정자가 만든 접합 — 건드리지 않는다) · `npm run trace:extract` 뒤 requirements.json 변화 여부 보고(정상 경로 지문은 6a17f93과 같아야 함) · `npm run trace:check -- --phase P1 --gate start` 통과
검증 명령: npm run build · npm test · npx vitest run --coverage --coverage.include=scripts/trace-lib.mjs · npm run trace:extract · npm run trace:check -- --phase P1 --gate start. lint = 없음. test:record = 없음(T-P0-05 전).
금지: 범위 밖 파일 · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`.
Placement: this machine (local), the user named it.
