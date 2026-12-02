역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-02 리뷰 — API 계약 규칙(docs/arch/05-api-contract.md) · packages/api-client 틀 · api:generate · api:check
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-02.md · docs/arch/01-backend-architecture-v1.md §6(185줄) · docs/impl/03-test-plan.md §1 T5 · docs/impl/01-task-list.md T-P1-02 · 02b · 02c 행
검토 대상: worktree t-p1-02(브랜치 Jake0415/t-p1-02) · 범위 5910b0c..35f6843
바뀐 파일: package.json · package-lock.json(dev 33개 추가 · 변경 · 삭제 0이라고 보고 — 이름 · 판 · resolved 주소 · install script만) · docs/arch/05-api-contract.md(새) · docs/arch/01-backend-architecture-v1.md(400줄) · packages/api-client/** · docs/impl/test-runs/20261202-1714_T-P1-02_처음.*
명령: `git diff 5910b0c..35f6843 -- . ':!package-lock.json'` · `git diff 5910b0c..35f6843 --stat -- package-lock.json`

중점:
1. **검사(api:check)가 거짓 통과하지 않는가**: x-perm이 PERMS에 없는 id · 배열 안 일부만 없는 id · x-errors가 domain 오류 코드 밖 · operationId 없음 · x-perm 없음 · 공개 표시(@public · @session)의 남용 경로(공개 표시만 붙이면 권한 검사를 피함 — 문서 규칙으로 막는가) · $ref 순환 · 응답 예시의 code · 상태 불일치. 순수 함수 시험이 거부를 실제로 단언하는가. 종료 코드 0/1/2 구분.
2. **계약 규칙 문서**가 설계 §6과 맞는가: 오류 응답 형식 · 403 범위 밖 · If-Match · Idempotency-Key · 커서 페이지 · SSE. 02b(BE 문서 내보내기 경로 apps/api/openapi/openapi.json) · 02c와 책임 경계가 분명한가 · 설계와 다른 구조를 새로 정하지 않았는가.
3. **생성 결정성 · T5**: 같은 입력 두 번 = 같은 글자 · 생성물에 절대 경로 · 시각 · 사용자 이름이 새지 않음 · 생성기 0.x 판 고정과 올릴 때 절차.
4. **fetch 도우미**: 오류 응답 좁히기가 domain 코드 아닌 값을 안전하게 처리 · 네트워크 실패 status 0 · AbortError 다시 던짐 · 비밀 값(토큰 · 쿠키)을 로그 · 오류 메시지에 넣지 않음.
5. lock: 새 패키지 resolved가 공개 npm 레지스트리 · integrity 있음 · install script 0 · 판 범위 표기 없음(`^` · `~`) · 깨끗한 ci 뒤 안쪽 node_modules 0(F-059) 주장 · 범위 밖 파일 변경 없음(apps/* · packages/rules · domain 수정 없음) · 커밋된 G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음.

금지: 파일 수정 · 커밋 · npm install/ci · trace:test · test:record · api:generate(파일을 씀) 실행. 읽기 · git diff · git show · `npx vitest run packages/api-client`(쓰기 없이 될 때만) · `npm run api:check -- packages/api-client/test/fixtures/sample.openapi.json`(읽기만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP102-). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
