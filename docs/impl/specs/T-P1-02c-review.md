역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-02c 리뷰 — 실제 OpenAPI 문서로 api-client 생성 · 허용 목록 @session 3건 · api:verify를 ci에
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-02c.md · docs/arch/05-api-contract.md §1-1 · §1-1-1 · §3 · §4-2 · §5 · docs/impl/03-test-plan.md T5
검토 대상: worktree t-p1-02c(브랜치 Jake0415/t-p1-02c) · 범위 6513e27..7001949
바뀐 파일: packages/api-client/contract/open-operations.json · packages/api-client/src/generated/{index,operations.gen,types.gen}.ts(생성물 — 내용은 생성기 출력인지 · 손으로 고친 흔적만) · packages/api-client/test/real-contract.test.ts(새) · package.json(api:verify · ci) · docs/arch/05-api-contract.md(§4-2 · 변경 기록) · docs/impl/test-runs/20261203-0756_T-P1-02c_처음.*
명령: `git diff 6513e27..7001949 --stat` · `git diff 6513e27..7001949 -- packages/api-client/contract packages/api-client/test package.json docs`
추적 ID: 없음

구현자 요약: 허용 목록 + authLogout(POST /api/v1/auth/logout) · authGetMe(GET /api/v1/auth/me) · authChangePassword(POST /api/v1/auth/password) — 모두 @session · ‘자기 자신 대상’(auth.controller.ts 70 ~ 118줄: 세션 쿠키 · @CurrentActor만, @Param/@Query 없음) · 생성물 operation 5개 · fetch.test.ts의 조각 본문(loginId)과 실제(id)가 달라 real-contract.test.ts에 실제 본문 런타임 시험 + TS 컴파일러 API로 생성 타입 컴파일 시험 · ci = build && api:verify && lint && test && test:integration · api:verify = api:export → api:generate → git diff --exit-code(CRLF 체크아웃 거짓 실패 없음 확인).

중점:
1. **권한 영향**: 세 항목이 §1-1 ‘자기 자신 대상’ 조건에 실제로 맞는가 — apps/api 코드에서 다른 사용자 id · 대상을 받는 길(본문 필드 · 쿠키 아닌 토큰 · 헤더)이 없는가. 목록 이유 문구가 근거와 맞는가. PERMS · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md 무변경.
2. api:verify가 거짓 통과할 길: 추적 안 된 새 생성 파일 · 지운 파일 · api:export 실패를 무시하는가(&& 연결) · Windows에서 git diff가 줄바꿈 차이를 숨겨 실제 내용 차이까지 숨기지 않는가.
3. ci 순서(api:verify를 build 뒤 · lint 앞) — 실패하면 멈추는가 · 작업 트리를 더럽혀(내보내기 · 생성 결과를 씀) 다음 단계에 영향이 없는가.
4. real-contract.test.ts가 실제로 단언하는가(컴파일 시험이 진단 0을 확인 · @ts-expect-error 거부 확인) · 시험이 작업 트리에 파일을 남기지 않는가.
5. 생성물이 생성기 출력 그대로인가(손으로 고친 흔적) · 05 문서 변경이 §4-2 · 변경 기록 범위인가 · 범위 밖 파일 없음 · G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음.
- 알려진 것(다시 올리지 않음): 05 §1-1-1 145줄 · §4 127줄의 ‘시험용 조각 기준’ 문장이 낡음 → F-143. T-P1-04 병합 때 x-errors 변경으로 재생성 필요(04 몫).

금지: 파일 수정 · 커밋 · npm install · api:export · api:generate · api:verify · ci · trace:test · test:record 실행(파일을 씀). 읽기 · git diff · git show · `npm run api:check`(쓰기 없음)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP102c-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
