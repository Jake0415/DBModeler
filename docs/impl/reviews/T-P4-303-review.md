# T-P4-303 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 3af5e73a)
```
• 치명 3 · 높음 3 · 중간 1 · 낮음 0
  [TP4303-01] 치명 · apps/worker/src/notify/mail-send.ts:75
  큐에 넣은 뒤 결재 문서 열람권이나 관리 변경 확인 권한이 회수돼도, 계정이 활성 상태면 기존 주소로 제목과 본문을 발송합니
  다. 주소가 변경된 경우에도 이전 주소로 발송합니다. 리뷰 지시서의 현재 열람권 요건과 N-07의 확인 대상 제한에 따라 SMTP
  발송 직전에 문서·요청별 권한과 현재 주소를 재검사하고, 자격을 잃은 행은 발송 대상에서 제외하세요.
  [TP4303-02] 치명 · apps/worker/src/notify/mail.ts:169
  Windows에서 실제 경로를 비교할 때 드라이브 문자를 제거합니다. 다른 볼륨에 있는 파일도 드라이브 아래 경로가 같으면 비밀
  폴더 안으로 판정돼 읽힐 수 있습니다. D-136 ③에 따라 실제 경로의 볼륨과 디렉터리 경계를 함께 확인하고, 다른 볼륨을 가리
  키는 바로가기의 거부를 시험하세요.
  [TP4303-03] 치명 · apps/worker/src/jobs/expiry.ts:55
  확인 기한이 지난 뒤 정기 작업 전에 사용자가 확인을 누르거나 새 프로필 변경을 신청하면 API가 기존 요청을 먼저 expired로
  바꿉니다. 이때 감사와 신청자 알림이 남지 않고, 정기 작업은 wait만 조회하므로 해당 요청을 건너뜁니다. T-P4-303 지시서 §2
  와 설계 §13.5에 따라 어떤 경로가 만료 상태를 먼저 확정하든 같은 트랜잭션에서 감사와 신청자 알림을 한 번 남기세요. API
  경로는 apps/api/src/org/admin-requests.service.ts:188 및 apps/api/src/org/admin-requests.service.ts:289입니다.
  [TP4303-04] 높음 · apps/worker/src/jobs/index.ts:117
  auth.break_glass 처리기가 등록되지 않아 이벤트가 도착하면 앱 알림 없이 전달 완료로 표시됩니다. packages/api-client/
  contract/fragments/auth-sso.openapi.json:359에서 303에 배정한 처리기를 등록하고, 비상 로그인한 사람을 제외한 사용 중인
  Admin에게 알림이 한 번씩 도착하는지 제품 등록 경로에서 검증하세요.
  [TP4303-05] 높음 · apps/worker/src/notify/mail.ts:101
  결과 메일 수신자를 전체 승인 이력에서 고릅니다. 앞 단계 이벤트의 처리가 늦어져 뒷 단계 승인이 먼저 기록되면, 뒷 단계 결
  재자도 앞 단계 결과 메일을 받을 수 있습니다. 실행 취소된 승인도 후보에 남습니다. docs/ux/mockups/settings.html:92의 수
  신 범위에 맞춰 해당 이벤트 시점까지 유효한 앞 단계 승인 이력으로 수신자를 계산하세요.
  [TP4303-06] 높음 · apps/api/src/common/idempotency.interceptor.ts:177
  POST /org/mail/test에서 Idempotency-Key를 빼면 공용 인터셉터가 서비스보다 먼저 VALIDATION_MALFORMED를 반환합니다. 계약
  은 VALIDATION_REQUIRED_INPUT을 요구하지만 통합 시험은 상태와 필드만 확인합니다. 누락과 형식 오류를 구별하고 통합 시험에
  오류 코드 단언을 추가하세요. 계약은 packages/api-client/contract/fragments/auth-sso.openapi.json:1325입니다.
  [TP4303-07] 중간 · apps/worker/src/notify/mail.ts:99
  메일 큐 등록은 서버 로컬 날짜로 수신 자격을 판정하고, 만료 작업과 SMTP 발송은 KST 날짜를 사용합니다. UTC 서버에서는 KST
  자정 이후에도 기한이 지난 계정을 큐에 넣어 실패 목록에 남길 수 있습니다. docs/arch/05-api-contract.md:354의 KST 규칙을
  결재 메일과 관리 변경 확인 메일의 큐 등록에도 적용하고, KST 자정 경계를 시험하세요.
  커밋 3af5e73a와 관련 사양을 정적으로 대조했습니다. 기존 단언 약화는 발견하지 않았으며, 테스트는 재실행하지 않았습니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-106 · Retrieve task from Orca
```
