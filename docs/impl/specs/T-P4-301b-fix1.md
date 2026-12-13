# T-P4-301b 수정 1 — 재리뷰 6 높음 1(R15 회귀) · 중간 1(R16, 같은 파일)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지(의존성은 이미 lock에 있음). main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). E2E 없음. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-103, 이 작업 브랜치 그대로(301b 커밋 83451cca 위). 역할 계약. 모델 claude-opus-5-5 · medium. 범위 · 금지는 301b와 같음.

## 고칠 것
- **TP4301-R15(높음 — 301b가 만든 회귀)** packages/domain/src/auth-sso.ts:148 — 소문자 스킴 제한이 공용 함수(normalizeHttpsUrl 등)에 들어가 명시적 OIDC 발급자 · NEODB_PUBLIC_URL의 대문자 `HTTPS://`까지 거절된다 → 기존 OIDC 설정이 sso_config_incomplete로 판정되어 로그인이 막힐 수 있다.
  - 소문자 스킴 제한은 **sso.entryUrl 입력 검증(DB 제약 auth_policy_url_ck와 맞추는 곳)에만** 둔다.
  - 발급자 검증 · 콜백 주소 계산은 301 수정 5까지의 스킴 처리(대소문자 무시, RFC 3986 §3.1)를 유지한다.
  - 시험: 대문자 스킴 OIDC 발급자 · NEODB_PUBLIC_URL → 설정 완전 · 콜백 주소 정상 / sso.entryUrl 대문자 → 400 그대로.
- **TP4301-R16(중간, 같은 파일)** auth-sso.ts:185 — `[192.0.2.1::]`를 IPv6 호스트로 허용. IPv4 표기는 IPv6 주소의 **마지막 32비트 자리**에 있을 때만 허용한다(`::` 뒤 압축 구간이 IPv4 뒤에 오면 거절). 거절 시험 추가.

## G1
- 임시 tsconfig tsc(방법 적기) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/domain packages/rules packages/api-client` · 통합 p4-301-auth · `npm run api:generate`(차이 없으면 그대로).
- 명령마다 통과 · 실패 · 건너뜀 수. 커밋 메시지: 기존 형식 + `opus-5-5 medium · 301b 수정 1`.
