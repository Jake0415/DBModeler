# T-P4-304 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 532c384b)
```
• 치명 0 · 높음 4 · 중간 2 · 낮음 0
  • [TP4304-01] 높음 · apps/web/src/pages/LoginPage.tsx:354
    SSO 전용 모드에서 중지·만료 계정의 복귀 문구와 SSO 시작 오류가 숨겨진 ID·비밀번호 폼 안에 표시됩니다. BH-login-023
    시험은 toHaveText만 써서 숨겨진 문구도 통과합니다. SSO 오류를 폼 밖에 표시하고, 폼이 숨겨진 상태에서 오류가 보이는
    지 검증하세요. 근거는 docs/ux/mockups/login.html:70과 docs/impl/trace/behaviors/login.json:290입니다.
  • [TP4304-02] 높음 · apps/web/src/pages/settings/org/OrgTab.tsx:418
    SMTP 저장 후 기관 정보 저장이 실패하면 실패 알림만 뜹니다. SMTP만 저장된 뒤 결재 정책 저장이 실패하면 465행에서 기
    관 정보가 저장됐다고 잘못 안내합니다. 실제로 저장된 항목과 저장 바에 남은 변경을 실패 경로마다 알리고, 두 경우를
    시험하세요. 근거는 docs/impl/specs/T-P4-103-fix1.md:8입니다.
  • [TP4304-03] 높음 · apps/web/src/pages/settings/authMailRules.ts:42
    SAML에서 OIDC로 바꿔도 이전 공급자의 발급자와 참조가 저장 본문에 남습니다. 기존 SAML 발급자가 유효한 urn:이면 OIDC
    에 필요한 환경 설정이 있어도 서버가 본문을 거절합니다. 프로토콜을 바꿀 때 이전 공급자 값을 재사용하지 않고 서버가
    새 설정을 채우도록 하세요. 근거는 docs/ux/14-user-account-auth.md:13과 packages/domain/src/auth-sso.ts:234입니다.
  • [TP4304-04] 높음 · e2e/behaviors/p4-304-login-sso.spec.ts:104
    BH-login-022 시험은 IdP로 나가는 요청까지만 확인합니다. 콜백 뒤 확인된 계정으로 로그인되는지와 로컬 잠금이 유지되
    는지 검증하지 않아 두 동작이 깨져도 태그가 통과합니다. 모의 IdP 인증을 완료한 뒤 로그인 계정과 로컬 잠금 상태를 단
    언하세요. 근거는 docs/impl/trace/behaviors/login.json:281과 D-094 §6입니다.
  • [TP4304-05] 중간 · e2e/behaviors/p4-304-settings-sso-mail.spec.ts:57
    테스트 발송 시험은 앞 시험이 저장한 SMTP 설정에 의존합니다. 빈 시드에서 이 시험만 실행하면 메일 꺼짐 응답으로 실패
    합니다. 발송 시험 자체에서 SMTP 설정을 준비하세요. 근거는 packages/api-client/contract/fragments/auth-
    sso.openapi.json:1472입니다.
  • [TP4304-06] 중간 · e2e/behaviors/p4-304-settings-sso-mail.spec.ts:107
    비관리자 시험은 API 403만 확인합니다. 인증 방식과 SMTP 조작이 화면에서 숨겨지는지, 표시되는 비활성 조작에 aria-
    disabled와 이유가 있는지 검증이 빠졌습니다. 비관리자 화면 단언을 추가하세요. 근거는 docs/impl/trace/behaviors/
    settings.json:1052와 리뷰 지시서의 권한 항목입니다.
  커밋 532c384b를 정적 검토했습니다. git diff --check는 통과했고 단위·E2E 시험은 실행하지 않았습니다.
```

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 a62bf1e4)
```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  a62bf1e4 재리뷰 결과
  • 01 고침 · SSO 전용 오류가 숨은 폼 밖에 표시되고, E2E에 가시성 단언이 추가됐습니다.
  • 02 고침 · 메일 저장 후 기관 정보나 결재 정책이 실패하면 실제 저장 항목과 저장 바에 남은 변경을 안내합니다.
  • 03 고침 · 프로토콜을 바꾸면 이전 발급자와 참조를 요청 본문에서 제외합니다.
  • 04 일부 · IdP 콜백, 계정 ID, 잠금 상태와 시각을 단언합니다. 로그인 후 화면에 머무는지는 검증하지 못합니다.
  • 05 고침 · 테스트 발송 시험이 메일 설정 API로 SMTP를 준비합니다.
  • 06 일부 · 비관리자에게 조작이 보이지 않는지 확인합니다. 권한 거절 화면을 확인하는 단언이 빠졌습니다.
  [TP4304-R01] 높음 · e2e/behaviors/p4-304-login-sso.spec.ts:135
  등록 API가 설정한 pwTemp: true를 남긴 채 auth만 바꿉니다. T-P4-302의 /auth/me는 이 계정에 pwChangeRequired: true를
  반환하고, 화면은 /login으로 되돌립니다. 현재 단언은 /dictionary에 잠깐 도달하고 /auth/me에서 ID가 맞으면 통과할 수
  있습니다. 등록 후 임시 비밀번호를 변경하고 잠금 상태를 재현한 뒤, 콜백 후 사전 화면이 렌더링되는지 확인하세요.
  UPDATE는 지시서의 직접 INSERT 금지에 해당하지 않으며, 사용자 등록·수정 API에는 auth 변경 필드가 없습니다. 근거는
  docs/impl/trace/behaviors/login.json:281, apps/api/src/auth/auth.controller.ts:292(T-P4-302), apps/web/src/session/
  SessionGate.tsx:158입니다.
  [TP4304-R02] 중간(후속) · e2e/behaviors/p4-304-settings-sso-mail.spec.ts:134
  요소 개수가 0이라는 단언은 로그인 화면이나 오류 화면에서도 통과합니다. 실제 비관리자 권한 거절을 확인하도록 기존
  e2e/behaviors/settings-org.spec.ts:96의 403 경로 단언을 함께 적용하세요.
  settings-org.spec.ts:104의 제목 변경은 docs/ux/mockups/settings.html:89와 일치하며 도메인 그룹 링크 단언도 유지됩니
  다. git diff --check는 통과했습니다. 이번 재리뷰에서 E2E는 재실행하지 않았으며, T-P4-302·303 연동 결과는 미확인입니
  다.
```

## 재리뷰 2 (gpt-6.2-sol · medium, 커밋 396e4358) — 통과(302 · 303 병합 뒤 병합)
```
• 치명 0 · 높음 0 · 중간 1 · 낮음 0
  R01 고침 · 임시 비밀번호를 변경한 뒤 SSO 콜백 후 표준 사전 화면에 머무는지 확인합니다.
  R02 고침 · 비관리자가 두 설정 경로에서 실제 403 화면에 도달하는지 확인합니다.
  ① e2e/behaviors/p4-304-login-sso.spec.ts:161 · 사전 제목이 표시되고, 대기 후에도 /dictionary와 제목이 유지되며 로그
  인 제목이 없음을 단언합니다.
  ② e2e/behaviors/p4-304-login-sso.spec.ts:125 · 등록·비밀번호 변경·잠금은 API로 처리하고, DB 변경은 auth 열의 허용된
  UPDATE 한 건입니다.
  ③ e2e/behaviors/p4-304-settings-sso-mail.spec.ts:135 · 403 경로와 두 문구가 docs/ux/mockups/settings.html:204, docs/
  ux/mockups/error.html:35와 일치합니다.
  ④ D-094 §6 · 기존 추적 태그와 계정 ID·잠금·로컬 로그인 거절 단언을 유지했습니다.
  [TP4304-R03] 중간(후속) · e2e/behaviors/p4-304-login-sso.spec.ts:138 · /auth/me가 401 JSON을 반환하거나
  pwChangeRequired를 누락해도 임시 비밀번호 해제 단언이 통과할 수 있습니다. 응답 200과 pwChangeRequired: false를 명시
  적으로 검증하세요. 근거는 apps/api/src/auth/auth.controller.ts:188입니다.
  git diff --check 통과. E2E 재실행은 미수행했습니다.
```
