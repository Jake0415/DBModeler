# T-P4-G6S3 리뷰 기록

## 리뷰 1 (gpt-6.2-sol medium, a02b01c1)
• 치명 0 · 높음 2 · 중간 3 · 낮음 0
  • [TP4G6S3-01] 높음 · apps/api/test/integration/auth-sso.test.ts:535 · BH-login-004는 SSO 실패 배너와 오류 ID를 요구하
    지만, 이 시험은 로컬 로그인 뒤 정책값을 확인합니다. D-094 §6에 따라 BH-login-004 태그를 떼고 F-1452 추적을 남기세요.
  • [TP4G6S3-02] 높음 · e2e/rbac/p4-bypass.spec.ts:861 · DA(tda)가 빠져 있고, Admin 성공은 망 제한을 해제한 뒤에만 확인합
    니다. DA의 403과 거절 감사를 확인하고, 실제 요청 주소를 포함한 허용 망에서도 Admin 성공을 검증하세요. 근거는 시험 계
    획 §1 T9와 docs/ux/14-user-account-auth.md:103입니다.
  • [TP4G6S3-03] 중간 · e2e/fixtures/mock-idp.ts:36 · MOCK_IDP_DATA_DIR를 바꾸면 API는 새 CA를 쓰지만 시험의 IdP 제어 요
    청은 기본 폴더의 CA를 읽어 TLS에 실패할 수 있습니다. MOCK_IDP_CA_FILE을 우선하고, 그다음 API와 같은 데이터 폴더에서
    CA를 읽으세요.
  • [TP4G6S3-04] 중간 · scripts/playwright-reporters.mjs:147 · 다른 드라이브와 UNC 경로에서 SSO 설정 주입이 조용히 생략되
    어 관문에서 다시 409가 날 수 있습니다. 지원하지 않는 경로는 실행 전에 진단하고 같은 드라이브의 경로를 안내하세요.
  • [TP4G6S3-05] 중간 · apps/api/test/integration/auth-sso.test.ts:542 · 보고된 RED는 환경 실패를 재현했지만, F-1452의 기
    본값 고정 회귀나 F-1498의 권한·감사 회귀에서 해당 단언이 실패하는 기록은 없습니다. 각 동작의 RED 결과를 남기세요.
  git diff --check와 공백 경로 변환을 직접 확인했습니다. 대상 SSO 파일의 시작·종료 DB 복원과 시험 API 환경 변수의 적용 범
  위를 코드에서 확인했습니다. 관문 순서 실행과 통합 시험은 재실행하지 않았습니다.

## 재리뷰 1 (gpt-6.2-sol medium, 546774f5) — 통과
• 치명 0 · 높음 0 · 중간 2 · 낮음 0
  01 고침 · apps/api/test/integration/auth-sso.test.ts:535에서 BH-login-004를 제거하고 [F-1452]로 추적합니다.
  02 고침 · e2e/rbac/p4-bypass.spec.ts:861에서 DA의 403과 거절 감사를 확인하고, :878에서 실제 IPv4 주소를 허용 망에 추가
  한 뒤 Admin의 200과 성공 감사를 확인합니다.
  ① 본문 단언이 실패해도 finally에서 local과 빈 허용 망으로 복원합니다. 컨텍스트 정리 자체가 실패하는 경우는 아래 후속 지
  적에 해당합니다.
  ② IPv4와 ::ffff:127.0.0.1은 정규식을 통과하고, ::1과 ::ffff:7f00:1은 실패함을 확인했습니다.
  ③ /audit/events의 실제 행을 행위명과 요청 사유로 찾고 not_admin 또는 network를 단언합니다. 행이 없으면 단언이 실패합니
  다.
  [TP4G6S3-R01] 중간 · e2e/rbac/p4-bypass.spec.ts:892 · 기존 정리 순서에서 anon.dispose()가 실패하면 정책 복원이 건너뛰어
  집니다. 중첩 finally로 복원 호출을 보장하세요.
  [TP4G6S3-R02] 중간 · e2e/rbac/p4-bypass.spec.ts:878 · IPv6 주소가 기록되면 Admin 성공 검증에 도달하지 못합니다. 제품의
  IPv4 전용 허용 망 규칙에 맞춰 관문 시험의 API 접속 경로를 IPv4로 고정하세요.
  git show --check와 주소 정규식을 확인했습니다. 통합 시험과 E2E는 실행하지 않았습니다.

판정: 높음 2 → 수정 1로 고침, 재리뷰 통과. 중간 03 ~ 05 · R01 · R02 → F-1500 ~ F-1504. 병합 4788938d.
