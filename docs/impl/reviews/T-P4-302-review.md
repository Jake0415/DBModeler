# T-P4-302 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 1c97347f)
```
• 치명 1 · 높음 6 · 중간 2 · 낮음 0 (리뷰어 첫 줄이 잘려 01 ~ 03을 다시 받음 — 합계는 조정자가 셈)
  [TP4302-01] 치명 · apps/api/src/auth/auth.controller.ts:136
  문제: 실패 잠금 시간이 지난 뒤에도 비상 로그인이 계속 거절됩니다. 실패 시 저장된 locked 상태는 로그인 성공 단계에서
  풀리지만, 그 전에 breakGlassCheck가 만료 시각과 관계없이 locked를 거절합니다. SSO 장애 중 유일한 비상 관리자가 이 상
  태에 들어가면 복구 경로가 막힙니다.
  근거: docs/ux/14-user-account-auth.md:81, docs/impl/decisions/D-136-p4-301-fix1.md §1.
  제안: 관리자 잠금과 만료된 실패 잠금을 구분하고, 비상 로그인과 정책 전환 재검사에 같은 판정을 적용하세요.
  [TP4302-02] 높음 · apps/api/src/auth/sso-saml.ts:85
  문제: Destination을 큰따옴표 속성만 인식하는 정규식으로 읽습니다. 작은따옴표를 쓴 정상 XML에서는 목적지 불일치 검사
  가 빠지며, 고정된 node-saml 버전은 서명된 bearer 단언의 Recipient 불일치를 경고로만 처리합니다.
  근거: packages/api-client/contract/fragments/auth-sso.openapi.json:183, OASIS SAML Web Browser SSO 프로필.
  제안: XML 파서로 응답의 Destination을 읽고, 검증된 단언의 bearer Recipient도 ACS 주소와 대조하세요.
  [TP4302-03] 높음 · apps/api/src/auth/sso-saml.ts:123
  문제: transient와 이메일 형식만 거절하므로 형식이 없거나 unspecified인 NameID도 불변 식별자로 계정에 연결됩니다.
  AuthnRequest의 persistent 요청은 응답 형식을 검증하지 않습니다.
  근거: docs/arch/05-api-contract.md:349, packages/api-client/contract/fragments/auth-sso.openapi.json:183.
  제안: 서명 검증을 거친 NameID의 형식이 persistent일 때만 연결에 사용하세요.
  [TP4302-04] 높음 · apps/api/src/auth/sso.controller.ts:60
  문제: 다른 사이트의 IdP가 ACS로 POST하면 SameSite=Lax인 기존 세션 쿠키가 전달되지 않습니다. 콜백이 새 쿠키를 설정해
  도 oldSession이 비어 있어 서버의 기존 세션은 살아 있습니다.
  근거: docs/arch/01-backend-architecture-v1.md:342, packages/api-client/contract/fragments/auth-sso.openapi.json:183,
  MDN SameSite 쿠키 동작.
  제안: SSO 시작 시 확인한 기존 세션을 브라우저에 묶인 흐름과 연결하고, 콜백 성공 트랜잭션에서 해당 세션을 폐기하세요.
  [TP4302-05] 높음 · apps/api/src/auth/auth.controller.ts:98
  문제: 일반 로그인과 비상 로그인 모두 인증 정책을 세션 생성 트랜잭션 밖에서 판정합니다. 그 사이 SSO 전용 전환이나 비
  상 접속 경로 변경이 커밋돼도 진행 중인 요청이 이전 정책으로 새 세션을 발급할 수 있습니다.
  근거: docs/arch/05-api-contract.md §4-13, packages/api-client/contract/fragments/auth-sso.openapi.json:706.
  제안: 정책 저장과 같은 잠금 기준으로 세션 생성 직전에 모드와 비상 접속 자격을 다시 확인하세요.
  [TP4302-06] 높음 · apps/api/src/auth/guards.ts:62
  문제: 비밀번호 기한이 지난 세션도 SESSION_PASSWORD_CHANGE_REQUIRED를 받습니다. 계약의 만료 전용 코드
  SESSION_PASSWORD_EXPIRED가 실제 가드에서 반환되지 않으며, BH-login-029 통합 시험은 403 상태만 확인합니다.
  근거: docs/arch/05-api-contract.md:352, apps/api/test/integration/auth-sso.test.ts:369.
  제안: 임시 비밀번호와 기한 만료를 구분해 각각의 오류 코드를 반환하고, OpenAPI와 통합 시험에서 코드까지 대조하세요.
  [TP4302-07] 높음 · apps/api/test/integration/auth-sso.test.ts:339
  문제: 비상 로그인 시험은 성공 시 세션·감사·outbox가 생성되는 경로만 확인합니다. 감사나 outbox 저장이 실패했을 때 앞
  선 세션 변경까지 롤백되는지 검증하는 사례가 없습니다.
  근거: docs/impl/03-test-plan.md:24 T4, packages/api-client/contract/fragments/auth-sso.openapi.json:359.
  제안: 저장 실패를 유도해 새 세션과 성공 감사·outbox가 남지 않고 기존 세션이 유지되는지 확인하세요.
  [TP4302-08] 중간 · apps/api/src/auth/sso-saml.ts:77
  문제: 재생 기록 만료를 계산할 때 검증된 단언 대신 전체 응답에서 큰따옴표 속성만 찾고, 라이브러리 만료 시각에 하루를
  더한 값으로 상한을 둡니다. 계약이 지정한 두 만료 시각 중 늦은 값에 60초를 더한 결과와 달라질 수 있습니다.
  근거: packages/api-client/contract/fragments/auth-sso.openapi.json:183 TP4301-06.
  제안: 검증된 단언에서 만료 속성을 읽어 계약식으로 계산하세요.
  [TP4302-09] 중간 · apps/api/src/auth/auth-policy.ts:52
  문제: 세션 서비스는 SESSION_IDLE_MIN 원값으로 만료를 판정하지만 /auth/me는 값을 5~480분으로 보정해 반환합니다. 예를
  들어 유휴 만료를 2분으로 설정하면 화면에는 5분으로 전달됩니다.
  근거: apps/api/src/auth/session.service.ts:160, packages/api-client/contract/fragments/auth-sso.openapi.json:2107.
  제안: 서버 판정과 응답이 같은 유휴 설정값을 사용하도록 맞추세요.
  커밋 1c97347f를 정적으로 검토했습니다. D-143의 공개 operation 5개는 fixture와 일치했고 기존 허용 목록 항목도 그대로
  였습니다. packages/domain/src/actor.ts 변경은 주석 한 줄이며 git diff --check를 통과했습니다. 단위·통합·브라우저 시
  험은 실행하지 않았습니다.
```
