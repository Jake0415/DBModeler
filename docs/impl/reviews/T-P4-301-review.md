# T-P4-301 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 0acb44b6)
```
• 치명 0 · 높음 5 · 중간 4 · 낮음 0
  [TP4301-01] 높음 · packages/rules/src/auth-sso.ts:55
  비상 로그인 규칙은 지정 여부와 추가 인증을 확인하지 않고, 허용망이 비어 있으면 모든 접속 경로를 허용합니다. SSO 전용 전
  환 검사에는 계정 만료와 임시 비밀번호 만료도 반영되지 않아 실제로 로그인할 수 있는 비상 관리자가 없어도 전환할 수 있습
  니다. 설계 §13.6과 인증 사양에 맞춰 지정 관리자, 허용망, 추가 인증을 계약에 반영하고, 저장 트랜잭션에서 유효한 비상 계
  정이 남는지 확인하세요. docs/arch/01-backend-architecture-v1.md:345 · docs/ux/14-user-account-auth.md:103
  [TP4301-02] 높음 · packages/rules/src/auth-sso.ts:108
  첫 SSO 연결은 변경·재할당 가능한 클레임이 기존 로그인 ID와 일치하면 허용합니다. link_conflict는 이미 연결된 계정만 보호
  하므로, 미연결 계정에는 검증된 불변 식별자를 사전 매핑하거나 재할당되지 않는 관리형 클레임을 요구해야 합니다. OIDC
  UserInfo를 사용할 때는 sub가 검증된 ID 토큰의 sub와 정확히 일치해야 한다는 조건도 콜백 계약에 명시하세요. docs/impl/
  specs/T-P4-301.md:20 · OpenID Connect Core §5.3.2
  [TP4301-03] 높음 · packages/rules/src/auth-sso.ts:125
  SAML 설정은 spEntityId가 없어도 사용 가능하다고 판정하지만, ACS 계약은 이 값으로 Audience를 검증하도록 요구합니다. 정책
  저장도 적용 시점의 공급자 설정이 완전한지 확인하도록 요구하지 않아 로그인할 수 없는 SAML 설정을 활성화할 수 있습니다.
  spEntityId를 필수로 하거나 신뢰할 수 있는 기본값의 출처를 정의하고, 활성화 전에 유효 설정을 검증하세요. packages/api-
  client/contract/fragments/auth-sso.openapi.json:176 · packages/api-client/contract/fragments/auth-sso.openapi.json:669
  [TP4301-04] 높음 · packages/domain/src/auth-sso.ts:37
  설정 API에서 받는 비밀 참조는 문자열 형식만 검사합니다. 프로세스가 읽을 수 있는 파일과 환경 변수 중 해당 연동에 할당된
  비밀만 조회하도록 범위를 제한하지 않으면, OIDC나 SMTP 연결에 다른 용도의 비밀이 사용될 수 있습니다. SSO 참조는 지시서의
  파일 마운트 범위로 제한하고, SMTP 참조는 설치 시 지정한 파일이나 환경 변수만 허용하세요. docs/impl/specs/T-P4-301.md:20
  · docs/impl/specs/T-P4-301.md:23 · docs/arch/01-backend-architecture-v1.md:225
  [TP4301-05] 높음 · packages/api-client/contract/fragments/auth-sso.openapi.json:176
  콜백 HTML의 meta refresh에 returnTo를 넣지만, 같은 출처 경로 검사와 별도로 필요한 HTML 속성 인코딩이 계약에 빠져 있습니
  다. C8에 맞춰 200 text/html을 유지한다면 출력 직전 경로 검증과 속성 인코딩을 명시하고, 시작·콜백 응답에 Cache-Control:
  no-store, 콜백에 Referrer-Policy: no-referrer를 요구하세요. docs/arch/05-api-contract.md:111 · OWASP HTML 속성 인코딩
  지침
  [TP4301-06] 중간 · packages/db/migrations/0037_p4_301_auth.sql:76
  OIDC 흐름에 PKCE 검증값이 없어도 행을 저장할 수 있고, DB는 계약상 600초인 흐름을 최대 1시간까지 허용합니다. neodb_ro의
  조회는 차단했지만, 소비되거나 만료된 검증값을 지우는 시점과 SAML 단언 ID를 보관할 최소 기간이 계약에 없습니다. OIDC 필
  수 값과 600초 상한을 DB에 맞추고, 검증값 삭제 시점과 단언의 유효 기간을 포괄하는 재생 방지 기록 보관 기준을 명시하세요.
  [TP4301-07] 중간 · packages/api-client/contract/fragments/auth-sso.openapi.json:1294
  테스트 메일은 요청자 주소로만 발송하지만, 요청마다 새 행을 만들고 시각을 업무 키로 사용합니다. 202 응답이 유실돼 재시도
  하면 같은 메일을 두 번 큐에 넣을 수 있습니다. Idempotency-Key로 최초 큐 등록 결과를 재사용하세요. docs/arch/05-api-
  contract.md:31
  [TP4301-08] 중간 · packages/domain/src/mail.ts:89
  긴 메일 업무 키를 접두부와 길이로 줄이면 접두부와 길이가 같은 서로 다른 요청이 같은 키를 얻습니다. 발송 기록의 유일 인
  덱스 때문에 정상 메일 한 건이 누락될 수 있습니다. 전체 요청 식별자와 수신자를 포함한 해시로 길이를 줄이고, 서로 다른 긴
  참조가 구별되는지 검증하세요. packages/db/migrations/0037_p4_301_auth.sql:109
  [TP4301-09] 중간 · packages/db/test/integration/p4-301-auth.integration.ts:79
  만료 통합 시험은 SQL 실행 성공만 확인해 갱신이 0건이어도 통과합니다. 시험은 expired_at::date <= until을 쓰지만 문서와
  스키마 주석은 엄격한 선행 비교를 설명합니다. 업무 시간대와 날짜 비교를 하나로 정하고, 최초 만료 1건·재실행 0건·기한 연
  장 후 재만료 1건과 sess_rev 변화를 단언하세요. docs/arch/05-api-contract.md:354 · packages/db/src/schema.ts:37
  커밋 0acb44b6에서 공개 operation 5개, 행위자 확인 제외 2개, PERMS 변경 0건을 확인했습니다. 0037 되돌리기 파일의 해시는
  실제 SQL과 일치했고, F-1354 시험은 0036까지만 적용하도록 고정했습니다. 잠금 파일은 +205/−2이며 기존 패키지 버전 변경·삭
  제는 없었습니다. 직접 추가한 라이브러리의 라이선스는 MIT 또는 MIT-0이며, Nodemailer의 Node ≥20 조건은 저장소의 Node 26
  범위와 맞습니다.
  git diff --check를 통과했습니다. Vitest는 기본 프로세스 실행이 EPERM으로 막혀 스레드 방식으로 재실행했고, 관련 7개 파일
  에서 237개 통과했습니다. DB 통합 시험과 설치 묶음 시험은 미실행입니다.
```

판정(조정자): 높음 01 ~ 05 수정 1([D-136](../decisions/D-136-p4-301-fix1.md)). 01의 추가 인증 · 허용망 기본값은 P6(F-1375). 중간 06 ~ 09는 같은 곳이라 함께 고침(안 하면 F-1376 ~ 1379).

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 318d5b33)
```
• 치명 0 · 높음 2 · 중간 1 · 낮음 0
  T-P4-301 수정 1 재리뷰 · 318d5b33
   항목    판정    확인 내용
  ━━━━━━  ━━━━━━  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   01      고침    비상 로그인과 SSO 전용 전환 재검사에서 기한 만료 · 임시 비밀번호 · 잠김 · 중지 계정을 제외한다.
   02      고침    local 계정의 자동 연결을 거절하고, OIDC UserInfo의 sub 일치를 검사하는 함수와 계약을 추가했다.
   03      일부    SAML spEntityId 필수 조건과 409 계약은 반영했다. OIDC 콜백 주소 검증이 불완전하다.
   04      일부    SSO와 SMTP가 범위 검사를 공유하고, 읽기 직전 실제 경로 재검사를 계약에 명시했다. UNC 경로는 거절하
                   지 않는다.
   05      고침    출력 직전 경로 검증, HTML 속성 인코딩, 시작·콜백 응답 헤더가 반영됐다.
   06      고침    600초 상한, OIDC nonce와 소비 전 PKCE 제약, 정리 시점이 반영됐다.
   07      일부    헤더는 필수가 됐다. 수신 주소가 바뀌면 같은 키로 최초 결과를 재사용하지 못한다.
   08      고침    긴 메일 업무 키에 전체 참조와 수신자를 SHA-256 입력으로 사용한다.
   09      고침    KST 만료 조건을 공유하고, 통합 시험에 1 → 0 → 1과 sess_rev 단언을 추가했다.
  [TP4301-R03] 높음 · packages/domain/src/auth-sso.ts:119
  oidcCallbackUrl은 HTTPS 형식을 정규식으로 확인해 유효하지 않은 포트가 있는 주소도 통과시킨다. 이 경우 OIDC 로그인을
  완료할 수 없는 설정이 저장되며 sso_config_incomplete가 반환되지 않는다. 수정 지시서 docs/impl/specs/T-P4-301-
  fix1.md:17에 맞춰 URL 파서로 콜백 주소를 검증하고, 잘못된 주소에서 저장 검사가 거절되는 시험을 추가한다.
  [TP4301-R04] 높음 · packages/domain/src/auth-sso.ts:54
  경로 정규화가 선행 슬래시 두 개를 하나로 합쳐 UNC 경로를 허용 폴더 아래의 로컬 경로처럼 판정한다. docs/impl/
  decisions/D-136-p4-301-fix1.md:18의 비밀 폴더 범위를 보장하려면 정규화 전에 UNC를 거절하고, SSO와 SMTP가 공유하는 검
  사에 경계 시험을 추가한다.
  [TP4301-R07] 중간 · packages/api-client/contract/fragments/auth-sso.openapi.json:1325
  재시도 업무 키에 현재 수신 주소가 포함된다. 최초 202 응답이 유실된 뒤 계정 이메일이 변경되면, 같은 Idempotency-Key가
  새 발송 행을 만들 수 있다. docs/arch/05-api-contract.md:31에 따라 사용자·operation·키로 최초 mailId와 to를 재사용하
  도록 계약을 수정하고, 주소 변경 뒤 재시도를 시험한다.
  관련 단위·계약 시험 68개가 통과했다. git diff --check를 통과했고 0037 SQL의 SHA-256이 되돌리기 스크립트와 일치했다.
  DB 통합 시험은 실행하지 않았다.
```

판정(조정자): 03 · 04 일부(R03 · R04 높음 — 덜 고침) → 수정 2(medium). R07 중간은 함께 고침(안 하면 F-1383).

## 재리뷰 2 (gpt-6.2-sol · medium)
```
• 치명 0 · 높음 1 · 중간 0 · 낮음 0
  • R03 · 일부 — OIDC 콜백과 IdP 주소가 isHttpsUrl을 공유하고, 범위를 벗어난 포트는 거절합니다. 일부 잘못된 콜백 주소는
    저장 검사를 통과합니다.
  • R04 · 고침 — SSO·SMTP 공용 검사에서 UNC·장치 경로를 정규화 전에 거절하고, 허용 폴더와 접두어만 같은 형제 폴더도 거절
    합니다.
  • R07 · 고침 — 재시도 키에서 수신 주소를 제외했습니다. DB 시험은 주소를 바꿔 같은 키로 삽입하면 23505가 나고 최초 행이
    유지되는지 검사합니다. 302가 최초 mailId·to를 202로 반환해야 한다는 동작은 API 계약에 명시돼 있습니다.
  [TP4301-R03] 높음 · packages/domain/src/auth-sso.ts:147
  new URL이 주소 끝의 제어 문자를 제거해 검증을 통과시키지만, 콜백을 만들 때는 원본 문자열에 경로를 붙입니다. 생성된 콜백
  을 URL로 파싱할 수 없는 경우에도 저장 검사가 ok를 반환하는 것을 확인했습니다. 공용 검사에서 빈 사용자 정보 표기도 허용
  합니다. docs/impl/specs/T-P4-301-fix2.md의 R03에 따라 원본 주소에서 제어 문자와 사용자 정보 표기를 거절하고, 최종 콜백
  이 유효하지 않으면 409 sso_config_incomplete가 되도록 경계 시험을 추가하세요.
  관련 단위·계약 시험 75개와 git diff --check가 통과했습니다. 기존 단언 약화는 없었습니다. DB 통합 시험은 이번 재리뷰에서
  재실행하지 않았습니다.
```

판정(조정자): R04 · R07 고침, R03 일부(높음 — 검사는 파싱된 URL, 콜백 생성은 원본 문자열). 원인 점검(수정 3): 같은 주소를 두 가지 모양으로 다룬다 → 정규화한 값 하나만 검사 · 저장 · 생성에 쓰게 한다. 사양 · 계약 · 크기 문제는 아님 → 수정 3(high).

## 재리뷰 3 (gpt-6.2-sol · high, 커밋 aedb6e74)
```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  R03 · 일부 고침. 최종 콜백 재검사와 실패 시 sso_config_incomplete 판정은 반영됐습니다. IdP 저장 경로는 앞뒤 공백을 계속
  허용합니다.
  • [TP4301-R10] 높음 · packages/rules/src/auth-sso.ts:177 · OIDC 발급자를 비워 둔 기존 설정에서
    https://idp.example.test:443/realm이 https://idp.example.test/realm으로 바뀝니다. 저장 검사는 ok지만 IdP가 기존 iss를
    반환하면 발급자 비교가 실패합니다. docs/arch/05-api-contract.md:348의 발급자 검증을 유지하려면 접속 주소는 정규화하고
    기존 발급자 문자열은 명시값으로 보존해야 합니다.
  • [TP4301-R03] 중간 · packages/domain/src/auth-sso.ts:245 · parseAuthPolicy가 검사 전에 앞뒤 스페이스를 제거해
    https://idp.example.test/realm을 저장합니다. docs/impl/specs/T-P4-301-fix3.md:12에 따라 원본을 검사 함수에 넘기고,
    저장 경로에도 앞뒤 공백 거절 단언을 추가하세요.
  관련 단위 시험 61개가 스레드 모드에서 통과했고 기존 단언은 유지됐습니다. 실제 IdP 연동과 SAML Destination 검증은 실행하
  지 않았습니다.
```

판정(조정자): R10 = 이번 수정이 만든 회귀(높음, 발급자 문자열이 정규화돼 iss 비교 실패) → 막는 실패. R03 남은 몫(저장 경로 앞뒤 공백 trim)은 원래 지적의 일부라 함께 고친다 → 수정 4(high, 작은 수정).

## 재리뷰 4 (gpt-6.2-sol · high, 커밋 d364a3ff)
```
• 치명 0 · 높음 1 · 중간 3 · 낮음 0
  • R10 · 일부 — 명시한 OIDC·SAML 발급자는 원문으로 저장되고 그대로 비교됩니다. 발급자를 비운 OIDC 설정은 정책 본문을 파
    싱할 때 IdP 주소 원문을 잃습니다.
  • R03 · 일부 — 앞뒤 공백이 있는 IdP 주소는 본문 스키마와 parseAuthPolicy에서 거절됩니다. 정책 저장 API의 HTTP 400 응답
    단언이 빠져 있습니다.
  [TP4301-R10] 높음 · packages/domain/src/auth-sso.ts:260
  발급자를 비우고 https://IDP.example.test:443/realm을 입력하면 파싱 결과에는 정규화된 주소와 issuer: null이 남습니다. 이
  결과로 저장 검사는 ok를 반환하지만, IdP가 입력 당시의 iss를 반환하면 비교에 실패합니다.
  docs/impl/specs/T-P4-301-fix4.md:11에 따라 환경 변수 우선순위를 유지하면서 대체 발급자 원문을 보존하고, 본문 파싱부터
  발급자 비교까지 잇는 시험을 추가하세요.
  [TP4301-R03] 중간 · packages/api-client/test/p4-301-contract.test.ts:137
  추가된 시험은 스키마의 거절과 파서의 VALIDATION_FORMAT을 확인합니다. docs/impl/specs/T-P4-301-fix4.md:13에서 요구한 저
  장 경로 검증을 마치려면 PUT /auth/policy에 앞뒤 공백이 있는 주소를 보내고 HTTP 400과 sso.entryUrl을 단언하세요.
  [TP4301-R11] 중간 · 후속 · packages/rules/src/auth-sso.ts:167
  NEODB_SSO_ISSUER는 형식 검사 전에 trim()을 거칩니다. 앞뒤 공백을 넣은 환경 변수 값이 공백을 제거한 발급자로 채택되는 것
  을 확인했습니다. 발급자 환경 변수도 원문을 검사해 공백이 섞인 값을 거절하세요.
  [TP4301-R12] 중간 · 후속 · packages/domain/src/auth-sso.ts:179
  SAML 발급자 검사와 저장 검사가 URI 문법에 어긋나는 urn:kda:idp|bad를 허용합니다. ADFS의 http 식별자와 urn은 계속 허용하
  되, 저장 전에 URI 문법을 검사하세요. Microsoft의 ADFS 식별자 문서, RFC 3986 §3
  기존 단언 두 건은 수정 지시와 일치하며 검증을 약화하지 않았습니다. 강화된 entryUrl 패턴은 정규화된 저장값과 일치합니다.
  수정 4의 단위·계약 시험 81개와 git diff --check가 통과했습니다. 실제 IdP 연동과 HTTP 저장 API는 실행하지 않았습니다.
```

판정(조정자): R10 일부(높음 — 발급자를 비운 OIDC에서 본문 파싱이 IdP 주소 원문을 잃음) → 수정 5(high, 마지막). R03 저장 API 400 단언 · R11 · R12(중간)는 같은 파일이라 함께. 수정 5 뒤에도 막는 실패가 남으면 조정자 결정(D-xxx).

## 재리뷰 5 (gpt-6.2-sol · high, 커밋 5017cda9)
```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  • R10 고침 · 지정된 OIDC 사례에서 저장·조회 후 IdP 주소 원문으로 iss를 비교합니다. 원문은 통과하고 정규화 값은 실패하
    며, 접속에는 정규화 주소를 씁니다.
  • R03 고침 · 계약 시험이 앞뒤 공백이 있는 IdP 주소의 저장 계획에서 400 VALIDATION_FORMAT, sso.entryUrl, 저장값 미생성을
    단언합니다.
  • R11 고침 · NEODB_SSO_ISSUER를 원문 그대로 검사해 공백과 제어 문자가 섞인 값을 거절합니다.
  • R12 일부 · 기존 http·urn 사례를 허용하고 urn:kda:idp|bad를 거절합니다. 대괄호 호스트의 URI 문법 검사가 불완전합니다.
  발급자 순서 · 명시값 → 환경 변수 → OIDC 주소 원문 순서는 docs/arch/05-api-contract.md:346의 빈 칸 보완 규칙과 일치합니
  다. 선택한 발급자의 정확 일치 비교도 유지돼 설계 §13.6의 계정 연결 기준에 부합합니다. OpenID Connect Discovery §5
  [TP4301-R13] 높음 · packages/rules/src/auth-sso.ts:217
  HTTPS://idp.example.test/realm을 넣으면 저장 계획이 200과 대문자 스킴 원문을 반환합니다. 이전 파싱 결과의 소문자 스킴은
  저장할 수 있었지만, 이제 반환하는 원문은 DB의 대소문자 구분 제약과 응답 스키마를 통과하지 못합니다. 수정 5 지시서
  12행의 원문 저장을 유지하면서 DB 제약과 요청·응답 스키마의 스킴 검사를 맞추고, 대문자 스킴의 저장·조회 단언을
  추가하세요. packages/db/migrations/0037_p4_301_auth.sql:62,
  packages/api-client/contract/fragments/auth-sso.openapi.json:1841
  [TP4301-R14] 중간 · 후속 · packages/domain/src/auth-sso.ts:172
  SAML 발급자 검사에서 잘못된 IP 리터럴 http://[abcd]/idp를 허용하고 유효한 IPvFuture 식별자 http://[v1.a]/idp를
  거절합니다. 대괄호 안을 IPv6 또는 IPvFuture 문법으로 검사하고 두 경계 사례를 단언하세요. RFC 3986 §3.2.2
  기존 단언과 추적 태그는 유지됐습니다. 단위·계약 시험 89개와 git diff --check가 통과했습니다. DB 통합 시험과 실제 HTTP
  요청은 실행하지 않았습니다.
  GPT-6.2-Sol high · ~\orca\workspaces\DBModeler\t-p3-103 · Orca 작업 지시 확인
```

판정(조정자): R10 · R03 · R11 고침, R12 일부. 남은 높음 R13(수정 5 회귀 — 대문자 스킴 원문이 DB 제약에 걸림) · 중간 R14 → 수정 5회 뒤 조정자 결정 [D-140](../decisions/D-140-p4-301-after-5.md): 채택 + 같은 브랜치 후속 T-P4-301b, 함께 병합.

## 재리뷰 6 — 301b (gpt-6.2-sol · medium, 커밋 83451cca)
```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  • R13 고침. 대문자·혼합 스킴의 IdP 주소는 저장 전에 400 VALIDATION_FORMAT (sso.entryUrl)으로 거절됩니다. 소문자
    https:// 주소는 원문을 보존하며 OpenAPI 설명도 이에 맞게 수정됐습니다.
  • R14 일부. [abcd]는 거절하고 [v1.a]는 허용합니다. IPv4 표기 뒤에 ::가 붙은 잘못된 IPv6 주소도 통과하는 문제가 남았습니
    다.
  [TP4301-R15] 높음 · packages/domain/src/auth-sso.ts:148
  IdP 주소에 적용할 소문자 스킴 제한이 공용 함수에 들어가면서, 이전에 허용되던 대문자 HTTPS:// 스킴의 명시적 OIDC 발급자
  와 NEODB_PUBLIC_URL도 거절됩니다. 기존 OIDC 설정이 sso_config_incomplete로 판정되어 로그인이 막힐 수 있습니다. 소문자
  제한을 sso.entryUrl 입력 검증에 적용하고, 발급자 검증과 콜백 주소 계산에는 기존 스킴 처리 방식을 유지하세요. RFC 3986
  §3.1
  [TP4301-R16] 중간 · packages/domain/src/auth-sso.ts:185
  [192.0.2.1::]를 SAML 발급자 호스트로 허용합니다. :: 양쪽을 합친 배열의 마지막 항목만 확인하므로, IPv4 표기 뒤에 압축 구
  간이 있어도 통과합니다. IPv4 표기가 원본 IPv6 주소의 마지막 32비트에 해당할 때만 허용하고, 이 경계 사례를 거절 시험에
  추가하세요. RFC 3986 §3.2.2
  기존 시험 단언은 약해지지 않았습니다. 83451cca의 도메인 함수와 git diff --check를 확인했습니다. Vitest와 DB 통합 시험은
  재실행하지 않았습니다. 지정된 이전 리뷰 파일은 4회차까지 있어 5회차 지적은 작업 지시서에 적힌 범위를 기준으로 확인했습
  니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-103 · Orca 작업 지시 확인
```

판정(조정자): R13 고침 · R14 일부. 새 R15 높음은 301b가 만든 회귀(대문자 OIDC 발급자 · NEODB_PUBLIC_URL까지 거절 → 로그인 막힘) → 막는 실패, R16(중간 · 같은 파일) 함께 → 301b 수정 1(medium).

## 재리뷰 7 — 301b 수정 1 (gpt-6.2-sol · medium, 커밋 7e253deb)
```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
  • R15 고침 · packages/domain/src/auth-sso.ts:148, packages/domain/src/auth-sso.ts:356 · sso.entryUrl에만 소문자
    https://를 요구합니다. 대문자나 혼합 대소문자 스킴의 OIDC 발급자는 원문을 유지하고, NEODB_PUBLIC_URL은 정규화된
    콜백 URL을 생성합니다.
  • R16 고침 · packages/domain/src/auth-sso.ts:186 · IPv4 표기는 IPv6 주소의 마지막 32비트에만 허용합니다. IPv4 뒤
    에 ::나 다른 그룹이 오면 거절합니다.
  통과. 7e253deb의 변경에서 새 지적이나 기존 단언 약화는 확인되지 않았습니다. Vitest는 프로세스 생성 권한 제한으로 스
  레드 모드에서 실행했으며, 관련 단위 테스트 70개가 모두 통과했습니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-103 · Fetch Orca task brief
```

판정(조정자): 통과(0 · 0 · 0 · 0). 301 + 301b 함께 병합(npm install · release-bundle · G4).
