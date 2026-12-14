# T-P4-G6S3 P4 G6 1회차 수정 ③ SSO 관문 환경 · SSO 시험

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: be · qa(SSO 설정 경로 · 시험 준비 — 조정자 허용)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-107, 브랜치 Jake0415/t-p4-g6s3(main 1fb492db — P4 목록 작업 모두 병합). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만).
- 모델 claude-opus-5-5 · medium · 회차 처음. 제품 기능 관문 수정 — 수정 5회까지(관문 G6 2회차 전에 병합해야 함).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: docs/impl/roles/_common.md · roles/be.md · qa.md, followups F-1434 · F-1498 · F-1431 · F-1414 · F-1452, docs/impl/reviews/T-P4-304 · 307-review.md, docs/impl/03-test-plan.md ‘미룬 항목 확인’.

## 공통
- 관문 실행 결과: main 체크아웃의 .trace/runs/2026-12-14T09-51-54-085Z(main 1fb492db, 관문 DB neodb_gate — playwright.json · vitest.json에 실패 내용 · 첨부). 읽기만 한다. 실패 판단은 이 결과의 오류 · 첨부로 시작한다.
- 관문은 전체 시험을 한 DB(neodb_gate)에서 차례로 돈다. 단독으로 통과하는 시험이면 **앞 시험이 남긴 설정 · 자료(인증 방식 · 자기 승인 · 결재 정책 · 역할 등)에 기대거나 그것을 되돌리지 않는 것**이 원인일 수 있다 — 시험이 쓰는 설정을 시작할 때 맞추고 끝날 때 되돌리게 고친다(단언은 약하게 하지 않는다).
- 시험 기대가 목업(docs/ux/mockups · assets/app.js)과 다르면 목업을 따른다(예: 결재 이력 ‘최종 승인’ → 목업 문구 ‘기관 담당자 승인’). 제품이 목업과 다르면 제품을 고친다(허용 범위 안에서) — 판단 근거(목업 파일:줄)를 보고에 적는다.
- 만들 수 없는 행(화면 · API가 아직 없음)은 단언을 약하게 남기지 말고 test.fixme(사유)로 두고 보고한다. 단위 시험만 있는 행은 화면 동작이면 E2E를 쓴다.
- 새 E2E 파일 이름은 e2e/behaviors/p4-g6<묶음>-*.spec.ts. 추적 태그는 [행 ID]를 시험 제목에.

## 고칠 것
- 아래 실패 11건 모두 ‘인증 방식 저장 409 sso_config_incomplete’. F-1434(Windows에서 API의 NEODB_SECRETS_DIR · NEODB_SSO_IDP_CERT_FILE이 드라이브 문자 없는 경로)와 관문 준비(e2e:db:prepare · 관문 .env)가 원인인지 확인하고, 관문 실행(main .env + neodb_gate)에서도 SSO 시험이 스스로 설정을 갖추게 고친다(시험 준비에서 SSO 설정 저장 · 끝나면 되돌림, 또는 경로 처리 수정). 보안을 낮추는 우회는 하지 않는다.
- F-1498(SSO만 모드 비상 로그인 권한 행) · F-1431(IdP로 가는 요청 GET 기대) · F-1414(/auth/me 200 · pwChangeRequired false 명시) · F-1452(auth-sso 통합 시험 기본값 외 값) — 함께 고친다.
- 재현: 이 worktree .env를 관문과 같은 모양(SSO 관련 변수 없이 · 있는 그대로)으로 두고 해당 파일을 돌려 409를 먼저 재현(RED).

### 실패한 시험(첫 오류)
- behaviors/p4-304-login-sso.spec.ts:97 failed :: Error: 인증 방식 both 저장 {"code":"CONFLICT_STATE","message":"저장하지 않았습니다. SSO 설정이 모자랍니다. SAML은 발급자 · IdP 주소 · 인증서 참조 · SP entityID, OIDC는 발급자 · 클라이언트 ID · 비밀값 참조 · 돌아오기 주소가 있어야 합니다","detail":{"reason":"sso_config_incomplete"}} / expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 409
- behaviors/p4-304-login-sso.spec.ts:107 failed :: Error: 인증 방식 both 저장 {"code":"CONFLICT_STATE","message":"저장하지 않았습니다. SSO 설정이 모자랍니다. SAML은 발급자 · IdP 주소 · 인증서 참조 · SP entityID, OIDC는 발급자 · 클라이언트 ID · 비밀값 참조 · 돌아오기 주소가 있어야 합니다","detail":{"reason":"sso_config_incomplete"}} / expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 409
- behaviors/p4-304-login-sso.spec.ts:125 failed :: Error: 인증 방식 both 저장 {"code":"CONFLICT_STATE","message":"저장하지 않았습니다. SSO 설정이 모자랍니다. SAML은 발급자 · IdP 주소 · 인증서 참조 · SP entityID, OIDC는 발급자 · 클라이언트 ID · 비밀값 참조 · 돌아오기 주소가 있어야 합니다","detail":{"reason":"sso_config_incomplete"}} / expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 409
- behaviors/p4-304-login-sso.spec.ts:194 failed :: Error: 인증 방식 sso 저장 {"code":"CONFLICT_STATE","message":"저장하지 않았습니다. SSO 설정이 모자랍니다. SAML은 발급자 · IdP 주소 · 인증서 참조 · SP entityID, OIDC는 발급자 · 클라이언트 ID · 비밀값 참조 · 돌아오기 주소가 있어야 합니다","detail":{"reason":"sso_config_incomplete"}} / expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 409
- behaviors/p4-304-login-sso.spec.ts:204 failed :: Error: 인증 방식 sso 저장 {"code":"CONFLICT_STATE","message":"저장하지 않았습니다. SSO 설정이 모자랍니다. SAML은 발급자 · IdP 주소 · 인증서 참조 · SP entityID, OIDC는 발급자 · 클라이언트 ID · 비밀값 참조 · 돌아오기 주소가 있어야 합니다","detail":{"reason":"sso_config_incomplete"}} / expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 409
- behaviors/p4-304-login-sso.spec.ts:213 failed :: Error: 인증 방식 sso 저장 {"code":"CONFLICT_STATE","message":"저장하지 않았습니다. SSO 설정이 모자랍니다. SAML은 발급자 · IdP 주소 · 인증서 참조 · SP entityID, OIDC는 발급자 · 클라이언트 ID · 비밀값 참조 · 돌아오기 주소가 있어야 합니다","detail":{"reason":"sso_config_incomplete"}} / expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 409
- behaviors/p4-304-login-sso.spec.ts:234 failed :: Error: 인증 방식 sso 저장 {"code":"CONFLICT_STATE","message":"저장하지 않았습니다. SSO 설정이 모자랍니다. SAML은 발급자 · IdP 주소 · 인증서 참조 · SP entityID, OIDC는 발급자 · 클라이언트 ID · 비밀값 참조 · 돌아오기 주소가 있어야 합니다","detail":{"reason":"sso_config_incomplete"}} / expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 409
- behaviors/p4-304-login-sso.spec.ts:256 failed :: Error: 인증 방식 sso 저장 {"code":"CONFLICT_STATE","message":"저장하지 않았습니다. SSO 설정이 모자랍니다. SAML은 발급자 · IdP 주소 · 인증서 참조 · SP entityID, OIDC는 발급자 · 클라이언트 ID · 비밀값 참조 · 돌아오기 주소가 있어야 합니다","detail":{"reason":"sso_config_incomplete"}} / expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 409
- behaviors/p4-304-settings-sso-mail.spec.ts:100 failed :: Error: {"code":"CONFLICT_STATE","message":"저장하지 않았습니다. SSO 설정이 모자랍니다. SAML은 발급자 · IdP 주소 · 인증서 참조 · SP entityID, OIDC는 발급자 · 클라이언트 ID · 비밀값 참조 · 돌아오기 주소가 있어야 합니다","detail":{"reason":"sso_config_incomplete"}} / expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 409
- behaviors/p4-307-notice-mail.spec.ts:127 failed :: Error: 인증 방식 sso 저장 {"code":"CONFLICT_STATE","message":"저장하지 않았습니다. SSO 설정이 모자랍니다. SAML은 발급자 · IdP 주소 · 인증서 참조 · SP entityID, OIDC는 발급자 · 클라이언트 ID · 비밀값 참조 · 돌아오기 주소가 있어야 합니다","detail":{"reason":"sso_config_incomplete"}} / expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 409
- behaviors/p4-307-sso.spec.ts:86 failed :: Error: 인증 방식 both 저장 {"code":"CONFLICT_STATE","message":"저장하지 않았습니다. SSO 설정이 모자랍니다. SAML은 발급자 · IdP 주소 · 인증서 참조 · SP entityID, OIDC는 발급자 · 클라이언트 ID · 비밀값 참조 · 돌아오기 주소가 있어야 합니다","detail":{"reason":"sso_config_incomplete"}} / expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 409

### 통과하지 않은 추적 행
- BH-login-019 | P4 | 실패 | SSO · 인증 모드가 SSO 겸용일 때 → ID · 비밀번호 폼 아래 ‘또는’ 구분선 + 버튼 ‘사내 SSO로 로그인 {프로토콜}’(예: SAML 2.0)
- BH-login-020 | P4 | 실패 | SSO · 인증 모드가 SSO 전용일 때 → 안내 ‘기관 통합 인증(SSO)으로 로그인합니다.’, ID · 비밀번호 폼 숨김, SSO 버튼이 주 버튼, 그 아래
- BH-login-022 | P4 | 실패 | SSO · 버튼 ‘사내 SSO로 로그인’ 클릭 → IdP 인증으로 이동 후 IdP가 확인한 계정으로 로그인 — 목업은 토스트 ‘SSO 인증 화면으로 이동합니다(목
- BH-login-023 | P4 | 실패 | SSO · IdP가 확인한 계정이 사용 중지 → ‘사용이 중지된 계정입니다. 관리자에게 문의하세요’
- BH-login-024 | P4 | 실패 | 비상 로그인 · 버튼 ‘SSO 장애 · 관리자 비상 로그인’ 클릭 → 버튼이 숨고 ID · 비밀번호 폼이 보이며 맨 위에 ‘비상 로그인 사유 *’ 칸(예시 ‘예:
- BH-login-025 | P4 | 실패 | 비상 로그인 · 검증 · 사유 비우고 [로그인] → ‘비상 로그인 사유를 입력하세요’, 사유 칸 포커스
- BH-login-026 | P4 | 실패 | 비상 로그인 · 검증 · SSO 전용 모드에서 Admin이 아닌 계정(또는 비상 모드 아님)으로 ID 로그인 → ‘지금은 SSO 로그인만 허용됩니다. 비상 로그인
- BH-login-027 | P4 | 실패 | 비상 로그인 · Admin 비상 로그인 성공 → 감사 로그 ‘관리자 비상 로그인’(사유) + 다른 Admin 전원에게 공지 알림 ‘관리자 비상 로그인 — {이름}
- BH-settings-080 | P4 | 실패 | 사용자 탭 · 인증 방식 · 올바르게 '인증 설정 저장' → 감사 로그 '인증 방식 변경'(전 → 후 · 프로토콜), '인증 방식을 저장했습니다 — (방식) ·


## 범위(쓰기 허용)
e2e/behaviors/p4-304-* · p4-307-* · e2e/rbac/(F-1498 행만) · apps/api/src/auth/** · apps/api/src/org/**(SSO 설정 경로) · apps/api/test/** · scripts/e2e-db-prepare*.mjs · scripts/worktree-env.ps1

## 금지
apps/web/src(필요하면 보고) · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push. 다른 G6 묶음이 맡은 시험 파일(아래 표).

| 묶음 | 맡은 시험 파일 |
|---|---|
| G6S1 | approvals-g6b10 · g6b11 · s04 · req-g6b16-a · -c · settings-user-areas · s13 |
| G6S2 | s02 · s03 · s23 · s12 · fixtures/actor-header · model-g6b04 · g6b05 · shell-p3 · perf/* · apps/web/test/login.test.ts |
| G6S3 | p4-304-login-sso · p4-304-settings-sso-mail · p4-307-* |
| G6S4 | 새 p4-g6s4-* (설정 화면) |
| G6S5 | 새 p4-g6s5-* (홈 · 알림 · 산출물) |
| G6S6 | states/mockup-states · p4-204-mypage · p4-203-mypage · 새 p4-g6s6-* · excel-import 관련 |

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest 파일(VITEST_MAX_FORKS=2) · 바꾼 API면 npm run test:integration(관련 파일) · 바꾼 E2E 파일 하나씩 --workers=1(여유 메모리 5GB 이상). 명령마다 통과 · 실패 · 건너뜀 · fixme 수.

## 보고 → worker_done
행 · 시험마다 원인(시험 · 제품 · 순서 의존) · 고친 내용 · RED 증거 · 남은 fixme(사유) · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
