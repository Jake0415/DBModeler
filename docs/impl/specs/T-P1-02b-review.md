역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-02b 리뷰 — API 앱 OpenAPI 3.1 내보내기 · x-perm(가드 메타데이터 한 곳) · x-errors 자동 · x-perm 대조 시험(F-113)
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-02b.md · docs/arch/05-api-contract.md §1 · §1-1 · §1-1-1 · §3 · §4-1
검토 대상: worktree t-p1-02b(브랜치 Jake0415/t-p1-02b) · 범위 f8d37d6..88cf849
바뀐 파일: apps/api/openapi/openapi.json(새) · apps/api/src/openapi/{document,routes,schemas,export}.ts(새) · apps/api/src/auth/perm-meta.ts(새) · apps/api/src/common/error-meta.ts(새) · apps/api/src/auth/auth.controller.ts(데코레이터 · import · 핸들러 이름 me→getMe, list→listEvents) · apps/api/src/health.controller.ts · apps/api/src/main.ts · apps/api/test/openapi.test.ts(새) · apps/api/package.json(@nestjs/swagger 12.1.3) · package-lock.json · package.json(api:export) · docs/impl/test-runs/20261202-2023_T-P1-02b_처음.*
명령: `git diff f8d37d6..88cf849 --stat` · `git diff f8d37d6..88cf849 -- apps package.json docs` · `git diff f8d37d6..88cf849 --stat -- package-lock.json`
추적 ID: 없음

구현자 요약: Nest preview로 포트 없이 문서 생성 · 키 글자 순 정렬 · 2칸 · 끝 줄바꿈. x-perm은 routes.ts collectRoutes → perm-meta.ts readPermMeta(가드와 같은 키 · 같은 reflector 호출 · 같은 순서: 공개 → 권한 id → 세션)에서만. 새 표시 메타데이터 `@SessionOnly()`(neodb:session)를 logout · password · me에 붙임 — **가드는 이 키를 읽지 않음**(표시 빠진 라우트와 구분하는 명시 표시). x-errors = 가드에서 나는 코드 + 핸들러 @Errors(domain ErrorCode), domain 순서 정렬, ApiError 참조. healthz · readyz는 @ApiExcludeController. api:check 남은 위반 3건 = 허용 목록에 없는 @session(logout · password · me) — 02c가 목록에 넣는다(조정자 판단: 05 §4-2 계획대로 02c에서). 핸들러 이름 변경으로 operationId를 맞춤(조정자: 받아들임 — 동작 무변경 확인만).

중점:
1. **x-perm이 실제 가드 판정과 어긋날 길**: readPermMeta가 가드와 다른 결과를 낼 수 있는가(키 · 우선순위 · 컨트롤러 수준 메타데이터 · 여러 @Can). `@SessionOnly`는 가드가 읽지 않는데 — 이 표시가 없어도 가드는 세션만으로 통과시키는가? 그렇다면 x-perm `@session`이 ‘표시가 붙은 라우트’만 뜻해 가드 실제 동작(표시 없음 = 세션만 필요)과 다른 뜻이 되는지, 대조 시험이 ‘표시 빠짐’을 실패로 잡는 근거가 가드 동작과 맞는지 판단.
2. 대조 시험이 모든 라우트를 모으는가(Nest 라우터에서 실제 등록 경로 · 메서드 · 전역 접두어 /api/v1 · 버전) — 새 컨트롤러가 추가되면 자동으로 들어오는가, 손으로 적은 목록에 의존하지 않는가.
3. x-errors가 실제로 그 라우트에서 날 수 있는 코드인가(가드 코드 추가 규칙) · 4XX/5XX 예시 code가 domain 코드이고 상태와 맞는가(05 §1 · C9).
4. 결정성 · 문서 내용(OpenAPI 3.1 · webhooks · callbacks 없음 · 비밀 값 · 내부 경로 없음) · api:check 남은 위반이 허용 목록 3건뿐인가.
5. 보안: 운영 앱에 Swagger UI · 문서 엔드포인트가 노출되지 않는가(main.ts) · 새 의존성 @nestjs/swagger 12.1.3 정확한 판 · lock 변경이 그 의존성 범위인가(@scarf/scarf postinstall은 install-scripts 정책으로 미실행 — 위험 판단).
6. auth.controller.ts 변경이 데코레이터 · import · 핸들러 이름뿐이고 동작 무변경인가 · 범위 밖 파일 없음 · G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음.
- 알려진 것(다시 올리지 않음): apps/api가 실제로 보내는 오류 code가 아직 소문자(forbidden 등)라 x-errors(domain 코드)와 다름 — 05 §2 메모 · 후속 F-138. GET /api/v1/audit이 커서 페이지가 아님(B0 임시). openapi.json CRLF 체크아웃(.gitattributes는 02c/T-P1-17).

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · api:export(파일을 씀) 실행. 읽기 · git diff · git show · `npx vitest run apps/api/test/openapi.test.ts`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP102b-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
