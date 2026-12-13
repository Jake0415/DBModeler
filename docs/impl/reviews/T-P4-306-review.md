# T-P4-306 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 ae7f6072)
```
• 치명 0 · 높음 5 · 중간 2 · 낮음 0
  [TP4306-01] 높음 · infra/dev/compose.sso-mail.yml:30
  문제: 일반적인 rootful Linux Docker에서 새 체크아웃의 /data 바인드 원본을 Docker가 만들면, node 사용자에게 쓰기 권한이
  없어 키 생성 단계에서 IdP가 종료된다.
  근거: T-P4-306 ‘만들 것’ 1항과 G1 기동 확인. Docker Compose 바인드 마운트 문서
  제안: 시작 전에 데이터 디렉터리의 쓰기 권한을 설정하고, 빈 데이터 디렉터리에서 문서의 up 명령으로 기동을 확인한다.
  끝
  Worked for 9s • 3:35 PM
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-107 · Orca 작업 지시 확인
  [TP4306-02] 높음 · infra/dev/mock-idp/saml.mjs:91
  문제: 기본 SAML 응답은 로그인 ID를 unspecified 형식의 NameID로 보낸다. 302 계약이 요구하는 persistent NameID가 없고,
  tsso1과 tsso1-reused의 NameID도 같아 문서의 link_conflict를 검증할 수 없다.
  근거: packages/api-client/contract/fragments/auth-sso.openapi.json:183 · docs/arch/02-dev-setup.md:106
  제안: 기본 NameID를 불변 sub로 보내고 첫 연결 클레임을 uid로 설정한다. 두 사용자의 uid는 같고 NameID는 다른지 단언한다.
  [TP4306-03] 높음 · infra/dev/mock-idp/server.mjs:132
  문제: replay는 새 흐름에 이전 응답을 그대로 보내므로 이전 InResponseTo가 남는다. 302 계약 순서에서는 단언 ID 재생 검사
  전에 in_response_to로 거절된다. 현재 시험은 예외 종류와 무관하게 통과한다.
  근거: packages/api-client/contract/fragments/auth-sso.openapi.json:183 · scripts/test/mock-idp.test.ts:227
  제안: 새 흐름의 InResponseTo를 사용하고 이전 단언 ID를 유지한 응답을 다시 서명한다. 재생 시나리오에서 replay를 확인한
  다.
  [TP4306-04] 높음 · infra/dev/mock-idp/server.mjs:266
  문제: sub_mismatch에서도 ID 토큰에 기본 연결 클레임인 preferred_username이 들어 있다. 계약대로 ID 토큰에서 클레임을 먼
  저 읽는 콜백은 UserInfo를 호출할 필요가 없어, 문서의 subject_mismatch가 발생하지 않을 수 있다.
  근거: packages/api-client/contract/fragments/auth-sso.openapi.json:260 · docs/arch/02-dev-setup.md:122
  제안: 이 사례에서 연결 클레임을 UserInfo에만 제공하고, 콜백이 UserInfo를 읽어 subject_mismatch로 거절하는지 확인한다.
  [TP4306-05] 높음 · infra/dev/mock-idp/server.mjs:294
  문제: 문서의 node infra/dev/mock-idp/server.mjs 직접 실행 경로는 0.0.0.0에 바인딩한다. 이 경로로 실행하면 모의 인증과
  시험 제어 엔드포인트가 루프백 밖에서도 접근 가능하다.
  근거: 리뷰 지시서의 127.0.0.1 바인딩 조건 · docs/arch/02-dev-setup.md:89
  제안: 직접 실행의 기본값을 127.0.0.1로 두고, 컨테이너 내부에서만 전체 인터페이스 바인딩을 명시한다.
  [TP4306-06] 중간 · e2e/fixtures/mailpit.ts:48
  문제: waitForMail은 HTTP 요청이 돌아온 뒤에만 제한 시간을 확인한다. 서버가 응답을 지연하면 기본 15초를 넘기고 수신자와
  제목을 담은 오류도 제때 나오지 않는다. 모의 IdP 요청에도 제한 시간이 없다.
  근거: e2e/fixtures/mailpit.ts:16 · e2e/fixtures/mock-idp.ts:43
  제안: 남은 대기 시간을 HTTP 요청에도 적용하고, 모의 IdP 요청에도 응답 제한 시간을 둔다.
  [TP4306-07] 중간 · scripts/test/mock-idp.test.ts:130
  문제: 코드 재사용 시험은 두 번째 요청에 틀린 PKCE 검증값을 사용한다. 코드가 소비되지 않는 회귀가 생겨도 PKCE 검사에서
  invalid_grant가 나와 시험이 통과한다.
  근거: D-094 §6 · infra/dev/mock-idp/server.mjs:250
  제안: 첫 교환의 성공을 확인한 다음 같은 코드와 같은 유효한 검증값으로 재요청해 코드 소비에 따른 거절을 확인한다.
  검증은 ae7f6072와 관련 계약을 기준으로 수행했다. Compose 설정 검사와 git diff --check는 통과했다. Docker 엔진 접근이 거
  부되어 실제 기동과 Mailpit 수신은 확인하지 못했다. Vitest는 임시 디렉터리 생성이 EPERM으로 막혀 27건 모두 실행되지 않았
  다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-107 · Orca 작업 지시 확인
```

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 3720596a)
```
• 치명 0 · 높음 1 · 중간 2 · 낮음 0
  • 01 일부 — 빈 데이터 폴더를 컨테이너에서 쓸 수 있게 했으나, 호스트 API의 파일 읽기 권한이 깨질 수 있습니다.
  • 02 고침 — 기본 SAML NameID는 persistent sub이고, 같은 uid로 다른 사용자가 들어오면 link_conflict를 단언합니다.
  • 03 고침 — 새 흐름의 InResponseTo로 서명하고 직전 단언 ID를 재사용합니다. 시험의 ID 존재 확인은 아래 지적에 남겼습니
    다.
  • 04 고침 — ID 토큰에서 연결 클레임을 빼서 UserInfo를 조회하게 하고 subject_mismatch를 단언합니다.
  • 05 고침 — 직접 실행 기본값과 호스트 공개 포트가 모두 127.0.0.1입니다.
  • 06 일부 — Mailpit 요청에는 남은 시간이 적용됩니다. 모의 IdP는 소켓 유휴 시간만 제한합니다.
  • 07 고침 — 첫 교환 성공 후 같은 코드와 유효한 PKCE 검증값으로 다시 요청해 코드 재사용 거절을 확인합니다.
  ① root 초기화는 개발 Compose에만 추가됐고, 호스트 마운트는 infra/data/mock-idp 한 곳입니다.
  ② 302 인계 시 실제 ACS의 link_conflict·replay와 실제 OIDC 콜백의 subject_mismatch가 각각 감사 사유로 남는지 확인해야 합
  니다. 이번 시험은 콜백 순서를 흉내 냅니다.
  [TP4306-R01] 높음 · infra/dev/compose.sso-mail.yml:15
  chown -R과 chmod 0700 적용 후, UID 1000이 아닌 Linux 호스트 개발 계정은 데이터 폴더에 들어갈 수 없습니다. docs/arch/02-
  dev-setup.md:99에 따라 실행한 호스트 API는 CA·SAML 인증서·OIDC 비밀 파일을 읽지 못합니다. 생성 파일의 소유권과 접근 권
  한을 호스트 API 실행 계정에 맞추고, 컨테이너 쓰기와 호스트 API 읽기를 함께 검증해야 합니다.
  [TP4306-R02] 중간 · e2e/fixtures/mock-idp.ts:53
  응답이 제한 시간보다 짧은 간격으로 조금씩 들어오면 요청 전체가 timeoutMs를 넘길 수 있습니다. 요청 시작부터 본문 수신 완
  료까지 하나의 취소 기한을 적용하는 편이 맞습니다.
  [TP4306-R03] 중간 · scripts/test/mock-idp.test.ts:304
  단언 ID 추출이 두 응답에서 모두 실패하면 null === null이 성립하고, acs도 같은 issuer|null을 재생으로 판정합니다. 원본
  ID가 비어 있지 않음을 먼저 단언한 뒤 재사용 여부를 비교해야 합니다. 근거는 D-094 §6입니다.
  검증은 lint, Compose 설정 검사, git diff --check가 통과했습니다. Docker API 접근이 거부돼 새 폴더 기동과 Mailpit 수신은
  확인하지 못했습니다. Vitest는 임시 폴더 생성이 EPERM으로 막혀 32건 모두 실행되지 않았습니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-107 · 확인해 수행할 Orca 작업
```

## 재리뷰 2 (gpt-6.2-sol · medium, 커밋 52bfb813) — 통과
```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
  • R01 일부 · infra/dev/compose.sso-mail.yml:23 — 초기화와 모의 IdP에 같은 UID·GID가 적용됩니다. 기본값과 1234:2345 설정
    을 확인했고, Windows 호스트에서 기존 CA·SAML 인증서·OIDC 비밀 파일을 모두 열 수 있었습니다. 빈 폴더에서 컨테이너가 새
    파일을 쓰는 동작은 Docker 엔진 접근 거부로 확인하지 못했습니다. Docker Desktop의 Windows 공유 권한
  • R02 고침 · e2e/fixtures/mock-idp.ts:57 — 요청 시작부터 본문 수신 완료까지 한 기한을 적용합니다. 로컬 HTTPS 확인에서
    본문 조각 5개를 받는 중에도 400ms 기한으로 요청이 종료됐습니다.
  • R03 고침 · scripts/test/mock-idp.test.ts:307 — 원본 단언 ID의 형식을 먼저 확인한 뒤 재사용 여부를 비교합니다. ACS 모
    의 구현도 ID가 없으면 거절합니다.
  • 06 고침 · e2e/fixtures/mock-idp.ts:57 — 앞선 리뷰에서 남았던 모의 IdP 요청에도 전체 기한이 적용됩니다.
  검증 · 52bfb813의 Compose 설정 검사와 git diff --check가 통과했습니다. Vitest는 임시 폴더 생성 권한 오류로 33건 모두 실
  행되지 않았습니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-107 · Get Orca task brief
```
