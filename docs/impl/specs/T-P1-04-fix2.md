역할: be
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 원래 지시서 docs/impl/specs/T-P1-04.md · 수정 1 지시서 T-P1-04-fix1.md
작업: T-P1-04 수정 2 — 재동기화 중 도착한 실제 회수 알림을 잃지 않기(TP104-23) + main(T-P1-02b OpenAPI) 합치기 · 충돌 정리 · OpenAPI 다시 내보내기
난이도: L4
모델 · effort: claude-fable-5-2 · max (L4 수정 2)   회차: 수정 2
기준 문서: 설계 docs/arch/01-backend-architecture-v1.md §13.6 · docs/arch/05-api-contract.md §4-1(x-perm · x-errors)
범위(쓰기 허용 경로): `apps/api/**` · docs/impl/test-runs/ (main 합치기로 들어오는 파일은 병합 커밋으로만)
의존 · 이어받기: 같은 worktree t-p1-04 · 브랜치 Jake0415/t-p1-04 · 직전 검토 SHA fbaf087. **npm install은 main 합치기 뒤 lock이 바뀌었을 때만**(이 worktree node_modules가 main 접합인지 먼저 확인 — 접합이면 설치하지 말고 ask, F-084).
권한 영향: 없음(가드 판정 · PERMS 무변경)
추적 ID: ARCH-13.6(새 시험 제목에 태그)

앞 회차(재리뷰 1 — Astra xhigh, 막는 지적, 채택):
- [TP104-23] 높음 · apps/api/src/common/sess-rev.listener.ts:230 · 343 — 복구(재연결) 중: 기존 표 9 · 재조회 스냅샷 3인 상황에서 스냅샷 적용 직전에 실제 회수 4가 도착하면 230행이 기존 9와 비교해 알림을 버리고, 343행이 표를 3으로 낮춰 **표와 구독자 모두 4를 놓친다**(HTTP는 DB 검사로 401이지만 구독자 — collab 등 — 는 회수 통지를 못 받음). 고칠 것: 재동기화 중 알림을 받은 사용자 id를 모아 스냅샷 적용 **뒤** DB에서 다시 확인해 반영 · 통지(또는 같은 효과의 순서 보장 — 방법을 보고). 회귀 시험: 기존 표가 DB보다 앞선 상태 + 재동기화 중 실제 회수 알림 도착을 한 시험에서 — 표 = 4 · 구독자 통지 1.
- 고치지 않음(후속): [TP104-24] 단건 확인 오류도 연결 전체 재연결 · 재시도 간격 초기화 → F-140 · [TP104-25] 기한 시험이 BEGIN 전에 만료(잠금 대기 중 만료 회귀를 못 잡음) → F-141 · [TP104-26] trapConfirm이 TCP 청크 단위 → F-142.

함께 할 것(병합 준비 — 회차로 세지 않음):
1. 이 브랜치에 main을 합친다(`git merge main` — T-P1-02b 98878f6 이후: guards.ts의 표시 상수 · 데코레이터가 auth/perm-meta.ts로 옮겨졌고 AppGuard가 readPermMeta로 판정, auth.controller.ts에 @SessionOnly · @Errors · 핸들러 이름 me→getMe · list→listEvents, 감사 목록 id String 직렬화, main.ts configureApp). 충돌은 **두 쪽 동작을 모두 살려** 정리(이 작업의 세션 · 회수 동작 + 02b의 메타데이터 · 직렬화).
2. changePassword의 새 거절(임시 비밀번호 기한 지남 = AUTH_TEMP_PASSWORD_EXPIRED) 등 이 작업이 더한 오류 코드를 해당 핸들러 `@Errors`에 더하고 `npm run api:export` → `apps/api/openapi/openapi.json` 갱신(대조 · 결정성 시험 통과). 새 라우트가 있으면 표시(@Can · @SessionOnly · @Public) 필수.
3. main을 합친 뒤 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1`을 다시 돌려 worktree DB를 main 마이그레이션(0001까지)에 맞춘다 → `npm run dev:api` 로그인 200 직접 확인(앞 회차 환경 문제 해소).

완료 기준:
- TP104-23 회귀 시험 RED → GREEN · `npm test` 통과 n · 실패 0 · 건너뜀 0 · `npm run test:integration` 3회 통과 · 불안정 0 · 바뀐 파일 줄 커버리지 80%
- `npm run lint` 0 · `npm run build` 0 · `npm run ci` 0 · 결정성(api:export 두 번 → git diff --exit-code apps/api/openapi 0) · `npm run api:check -- apps/api/openapi/openapi.json` 남은 위반 = 허용 목록 밖 @session 3건뿐(02c가 목록에 넣는 중)
- 직접 확인: dev:api(서버 두 개)에서 회수 전파 · 로그인 · 감사 목록 id 문자열
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-04 --gate G1 --round 2 --model "claude-fable-5-2 · max"` → 요약 두 파일 커밋 · 경로를 보고에
검증 명령: npm run build · npm run lint · npm test · npm run test:integration · npm run ci · npm run api:export · npx vitest run --coverage … · npm run trace:test · npm run test:record …
금지: 범위 밖 파일 · packages/* · 가드 판정 동작 변경 · main 병합/push(브랜치에 main을 합치는 것은 허용) · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄` + 충돌 파일과 정리 방법.
Placement: this machine (local), the user named it.
