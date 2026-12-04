역할: be
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, .claude/skills/tdd-workflow/SKILL.md
작업: T-P1-F138 수정 1 — 리뷰 치명 3 · 높음 4(로그인 실패 경로 보안 · 감사 원자성 · 로그 누출 · 잠금 해제 경합 · 세션 갈래 · 계약 · detail 값)
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1 (2026-12-04 모델 규칙)
worktree: t-p1-f138(브랜치 Jake0415/t-p1-f138) 그대로. 직전 검토 SHA: 2a950e3.
기준 문서: 원래 지시서 docs/impl/specs/T-P1-F138.md(표 1 ~ 17 · 조정자 판정 ① ~ ⑤, 60줄 · 83줄부터) · decisions/D-009 · docs/ux/14-user-account-auth.md §8 · docs/arch/01-backend-architecture-v1.md §13.5 · §13.6
범위(쓰기 허용): apps/api/src/** · apps/api/test/** · apps/api/openapi.json(api:export 결과) · packages/api-client/src/generated/**(`npm run api:generate` 결과만 — 손으로 고치지 않음) · docs/impl/test-runs/

고칠 것(리뷰 원문 요약 — 모두 막는 실패):
1. **TPF138-01 치명** (auth.controller.ts:51) — 없는 ID · SSO 계정은 Argon2 검증을 건너뛰고, 로컬 계정의 틀린 비밀번호는 검증 + DB 갱신 · 감사까지 거쳐 처리 시간으로 계정 유무를 알 수 있다. → 없는 ID · SSO에도 같은 매개변수의 더미 해시 검증을 돌린다. DB 갱신 · 감사 비용 차이는 없앨 수 있는 만큼(예: 없는 ID도 같은 성격의 감사 '로그인 실패' 기록을 남기는지는 지시서 · 14 §8 기준으로 판단해 보고). 시험: 없는 ID · SSO 경로에서 검증 함수가 호출됨(호출 단언). 시간 측정 시험은 불안정하므로 쓰지 않는다.
2. **TPF138-02 치명** (auth.controller.ts:55) — 실패 횟수 · 잠금 UPDATE가 감사 기록보다 먼저 커밋되어, 감사 저장이 실패하면 감사 없는 잠금 변경이 남는다. → 원자 UPDATE와 감사 저장을 한 트랜잭션으로(§13.5 · §13.6). 시험: 감사 저장 실패 주입 → 실패 횟수 · 상태 롤백(통합).
3. **TPF138-03 치명** (common/error.filter.ts:28) — 500 본문은 숨기지만 서버 로그에 남기는 Drizzle 예외(DrizzleQueryError)에 SQL 바인딩 값이 들어가, 로그인 실패 갱신 · 비밀번호 변경 중 DB 오류면 비밀번호 검증값이 로그에 남을 수 있다. → 허용한 메타데이터(오류 이름 · SQLSTATE · 요청 id · 경로)만 기록, params · query 원문 · cause 체인의 바인딩 값은 기록하지 않음. 시험: 바인딩 값을 가진 DrizzleQueryError를 던져 로그 출력에 그 값이 없음.
4. **TPF138-04 높음** (session.service.ts:198) — 잠금 해제 뒤 새 실패로 상태 · 횟수가 이전 값에 다시 도달하면, 해제 전에 시작한 요청도 조건을 통과해 횟수를 올리고 감사를 남긴다(값 비교 조건의 ABA). F138 60줄 · D-009는 해제가 먼저 커밋되면 0행 갱신. → 관리 작업(초기화 · 해제 · 중지)마다 증가하는 버전(기존 rev 칸이 있으면 그것)을 UPDATE 조건에 사용. 마이그레이션이 필요하면 **멈추고 조정자에게 ask**(packages/db는 계약 담당 범위). 시험: 해제 → 새 실패로 같은 값 도달 → 해제 전 요청은 0행.
5. **TPF138-05 높음** (session.service.ts:118) — 만료로 이미 청소된 세션도 뒤에 사용자 rev가 바뀌면, 쿠키를 기억하는 인스턴스는 SESSION_REVOKED, 다른 인스턴스는 SESSION_EXPIRED — 인스턴스마다 다르다. → 행이 없을 때 사후 사용자 rev로 삭제 원인을 추론하는 분기를 없앤다(행 없음 = SESSION_EXPIRED, 판정 ① 표). 시험: 만료 청소 뒤 회수 → 두 경로 모두 같은 code.
6. **TPF138-06 높음** (openapi.json:1026) — 로그인 경로의 400 · 413 · 415 VALIDATION_MALFORMED와 500 SERVER_INTERNAL이 OpenAPI에 없다. → 공통 오류를 데코레이터로 계약에 넣고 `npm run api:export` → `npm run api:generate` 결과 커밋. 시험: 실제 응답의 상태 · code가 계약 목록에 있는지 대조(route-contract 방식).
7. **TPF138-07 높음** (auth.controller.ts:22) — 잠금 `minutes` · 기한 만료 `until`이 문구에만 들어가고 `detail`에 없다. 프런트 apps/web/src/session/authError.ts는 detail에서 읽는다. → 비밀번호 확인을 통과한 그 분기에서만 detail에 값. 시험: 응답 본문 전체 단언(통합 시험의 기대값 갱신).

완료 기준:
- TDD: 지적마다 RED 확인 → GREEN(RED 발췌를 보고에). 바뀐 파일 줄 커버리지 80% 이상.
- `npm run lint` 0 · `npm run ci` 0(통합 포함 — Docker 필요, 2026-12-04 한때 꺼졌다가 다시 켬).
- api:verify가 생성물을 줄 끝만 다르게 다시 쓰면 `git diff --ignore-cr-at-eol --stat` 0 확인 뒤 되돌림.
- G1: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-F138 --gate G1 --round 수정1 --model "claude-opus-5-5 · medium"` → 요약 커밋.
금지: 범위 밖 파일 · packages/db(마이그레이션) · packages/domain · packages/rules · npm install · main 병합 · push · PERMS 변경.
보고: 완료 보고 형식 + 지적별 처리(파일:줄 · 시험 이름) + TDD 증거 + 새 SHA.
