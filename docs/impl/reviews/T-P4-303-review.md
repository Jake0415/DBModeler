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

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 97b01672)
```
치명 1 · 높음 1 · 중간 1 · 낮음 0
  • 01 일부 · 발송 전 열람권과 확인 자격을 재검사하지만, 주소를 읽은 뒤 변경되면 이전 주소로 발송할 수 있습니다.
  • 02 고침 · 실제 경로의 드라이브와 디렉터리 경계를 확인하고, 다른 볼륨으로 이어지는 바로가기를 거부합니다.
  • 03 일부 · 상태 변경과 감사 기록은 같은 트랜잭션에 들어갑니다. API와 worker의 만료 처리 함수가 따로 있고, 신청자 알림의 날짜 기준이 다릅니다.
    의 날짜 기준이 다릅니다.
  • 04 고침 · 제품 outbox에 auth.break_glass 처리기를 등록했습니다. 통합 시험은 로그인한 본인 제외, 공지 내용, 재전달 시
    중복 방지를 단언합니다.
  • 05 고침 · 이벤트보다 앞선 승인 중 그 시점까지 실행 취소되지 않은 승인으로 결과 메일 수신자를 제한합니다.
  • 06 고침 · orgTestMail은 키가 없으면 VALIDATION_REQUIRED_INPUT, 형식이 틀리면 VALIDATION_MALFORMED를 반환합니다. 통합
    시험이 두 코드를 각각 단언합니다.
  • 07 고침 · 두 메일 큐 경로가 KST 날짜를 사용합니다. 결재 메일 통합 시험은 KST 자정 전후의 수신 자격을 단언합니다.
  지정 점검
  • ① 메서드 메타데이터를 orgTestMail에만 붙였습니다. 다른 operation은 누락과 형식 오류 모두 기존 VALIDATION_MALFORMED를
    유지합니다.
  • ② API의 FOR UPDATE와 worker의 FOR UPDATE SKIP LOCKED가 같은 요청을 두 번 확정하는 것을 막습니다. 추가 시험은 API가 먼
    저 끝난 뒤 worker를 실행하는 순서만 검증합니다. 알림 결과는 KST 자정 경계에서 달라질 수 있습니다.
  • ③ Windows 드라이브 문자의 대소문자는 무시하고, 폴더 경로의 대소문자는 그대로 비교합니다. UNC와 다른 볼륨으로 해석된
    바로가기는 거부합니다. Windows 실제 파일시스템에서 재실행하지 않았습니다.
  지적
  • [TP4303-R01] 치명 · apps/worker/src/notify/mail-send.ts:72 · 수신 주소를 먼저 읽고 문서·요청·권한을 추가 조회합니다.
  • [TP4303-R01] 치명 · apps/worker/src/notify/mail-send.ts:72 · 수신 주소를 먼저 읽고 문서·요청·권한을 추가 조회합니다. 그 사이 주소 변경이 확정되면 최신 권한 검사를 통과해도 민감한 제목이 이전 주소로 발송될 수 있습니다. 수정 1 지시서 01의 발송 직전 현재 주소 요건에 맞춰 주소와 자격을 함께 확인하고, 발송 인계까지 주소 변경·권한 회수와 순서를 보장하세요.
    worker는 KST 날짜로 판정합니다. UTC 서버의 KST 자정 직후에는 전날 사용 기한이 끝난 신청자에게 API가 먼저 확정할 때만
    알림이 저장됩니다. 두 경로에 같은 만료 시각과 KST 자격 규칙을 적용하고, 어느 쪽이 먼저 확정하든 같은 결과가 나오는지
    검증하세요.
  • [TP4303-R03] 중간 · apps/api/test/integration/p4-303-expiry-mail.test.ts:140 · 새 만료 시험의 [N-07]은 만료 결과를 단
    언합니다. N-07의 요구사항은 확인 요청을 기관 담당자에게 앱 알림과 메일로 보내는 동작입니다. D-094 §6에 맞춰 만료 및
    결재 메일 자정 시험에 붙은 [N-07]을 실제 단언과 일치하는 태그로 정리하세요. 근거는 docs/ux/review/claude-r2rbac-
    agree.md:151입니다.
  커밋 97b01672를 정적으로 검토했습니다. git diff --check는 통과했고, 테스트는 재실행하지 않았습니다.
```

## 재리뷰 2 (gpt-6.2-sol · medium, 커밋 e354d7a5)
```
• 치명 0 · 높음 2 · 중간 1 · 낮음 0
  • R01 고침 · 수신자 행을 잠근 뒤 최신 주소와 자격을 읽습니다. 같은 행을 쓰는 주소 변경과 권한 회수는 SMTP 인계가 끝
    날 때까지 기다립니다.
  • R02 고침 · API와 worker가 확정 시각의 kstDate(now)로 신청자 알림 자격을 판정합니다.
  • R03 일부 · 자동 취소 시험의 [N-07]은 교체됐습니다. 일부 새 태그는 실제 단언과 어긋납니다.
  ① 확인한 경로에서 교착 고리는 발견하지 못했습니다. SMTP 연결·인사 제한은 각각 15초이고, 소켓의 30초 제한은 유휴 시간
  기준입니다. Nodemailer SMTP 문서
  ② API와 worker 모두 until <= now에서 요청을 만료 처리합니다. KST 날짜는 신청자 알림 자격에 적용합니다.
  ③ 변경 전후 단언은 유지됐습니다. 태그와 단언의 불일치는 아래 R03에 남겼습니다.
  • [TP4303-R04] 높음 · apps/worker/src/notify/mail-send.ts:137 · SMTP 응답을 기다리는 동안 수신자의 로그인과 계정 저
    장이 같은 행 잠금에 막힙니다. 로그인 성공 경로도 이 행을 갱신합니다(apps/api/src/auth/session.service.ts:215). 메
    일 인계 순서를 보장하면서 SMTP 시도 전체에 짧은 종료 기한을 두고, 기한에 전송을 취소한 뒤 잠금을 해제하세요.
    PostgreSQL 행 잠금 · Nodemailer 전송 취소
  • [TP4303-R05] 높음 · apps/worker/src/notify/mail-send.ts:75 · 잠금 대기 중 KST 자정이나 확인 기한을 넘겨도 대기 전
    시각(:117)으로 자격을 판정해 만료된 수신자에게 발송할 수 있습니다. 잠금을 획득한 뒤 시각을 다시 읽어 자격을 판정하
    세요.
  • [TP4303-R03] 중간 · apps/api/test/integration/p4-303-expiry-mail.test.ts:58 · apps/worker/test/integration/expiry-
    mail.test.ts:112 · [BH-settings-030]은 저장·감사를 단언하는 it에 붙이세요. [N-04] 시험은 만료 예고 발행만 단언하므
    로, 남은 업무 표시까지 요구하는 태그 대신 실제 단언에 맞는 ID를 쓰세요(docs/ux/review/claude-r2rbac-agree.md:142).
  git show --check e354d7a5 통과. 통합 시험은 실행하지 않았습니다.
```

## 재리뷰 3 (gpt-6.2-sol · high, 커밋 bb28ab58)
```
• 치명 0 · 높음 1 · 중간 3 · 낮음 0
  • R03 일부 · [BH-settings-030]은 저장·감사를 단언하는 PUT 시험으로 옮겼습니다. [R-09]와 만료 예고 단언의 불일치는 남
    았습니다.
  • R04 고침 · 계정 행 잠금 대기에 lock_timeout을 적용하고, SMTP 종료 기한에 취소 신호를 보낸 뒤 트랜잭션을 끝냅니다.
  • R05 고침 · 잠금 획득 뒤 읽은 now()를 KST 계정 만료일과 확인 요청 기한 판정에 모두 씁니다.
  ① 잠금 시간 초과 경로는 SMTP 호출 없이 시도 수를 유지합니다. 잠금 충돌이 반복되면 발송이 무기한 밀릴 수 있습니다.
  ② SMTP 서버가 메일을 수락한 뒤 최종 응답이 늦으면 같은 메일을 재발송합니다. 수락 여부가 불명확한 경우의 처리 정책은
  명시되어 있지 않습니다.
  ③ 새 통합 시험은 잠금 대기 중 KST 자정과 확인 기한을 각각 넘겨 발송이 차단되는지 단언합니다.
  ④ [BH-settings-030]은 저장·감사 단언과 맞습니다. [R-09]는 계정 사용 기한과 로그인 제한을 다루며, 해당 시험은 7일·1일
  예고 발행과 중복 억제를 단언합니다. 기존 단언은 유지됐습니다.
  • [TP4303-R06] 높음 · apps/worker/src/notify/mail-send.ts:231 · SMTP가 메일을 수락하고 6초에 최종 250을 응답하면 이
    전에는 한 번으로 끝났지만, 기본 5초 기한에서는 실패로 기록하고 다시 보냅니다. D-148 ②의 재시도 정책에 수락 여부 미
    확인 상태의 처리 기준을 명시하고, 최종 250 지연 사례를 시험하세요.
  • [TP4303-R07] 중간 · 후속 · apps/worker/src/notify/mail-send.ts:214 · 60초마다 같은 잠금과 충돌하면 시도 수가 늘지
    않아 실패 목록에도 올라오지 않습니다. 발송 시도 수를 유지하면서 장기 보류를 감지할 기준을 두세요.
  • [TP4303-R03] 중간 · apps/worker/test/integration/expiry-mail.test.ts:113 · [R-09]가 7일·1일 예고 발행 단언과 맞지
    않습니다. T-P4-303의 만료 예정 알림 요구사항에 맞는 추적 ID를 연결하세요.
  • [TP4303-R08] 중간 · 후속 · apps/worker/test/integration/expiry-mail.test.ts:358, apps/worker/test/integration/
    expiry-mail.test.ts:392 · 새 [BH-mypage-060] 시험 두 건은 종료 기한과 잠금 재시도를 확인합니다. 연락처 저장·감사·
    새 주소 발송을 요구하는 이 태그를 실제 단언에 맞는 ID로 교체하세요.
  git show --check bb28ab58 통과. 단위·통합 시험은 실행하지 않았습니다.
```

## 재리뷰 4 (gpt-6.2-sol · high, 커밋 75cee9e7)
```
[assistant] 치명 0 · 높음 1 · 중간 0 · 낮음 0
- **R06 일부** · DATA 끝 표시를 보낸 뒤 최종 응답이 없으면 `unconfirmed`로 기록합니다. 소켓 쓰기가 밀리면 끝 표시를 보내기 전에도 같은 판정이 나옵니다.
- **R08 고침** · `apps/worker/test/integration/expiry-mail.test.ts:358`, `apps/worker/test/integration/expiry-mail.test.ts:392`의 태그를 `[N-07]`로 바꿨으며 기존 단언을 유지했습니다.
- **① 시점** · Nodemailer 모의 소켓에서 DATA 끝 표시가 소켓에 전달되기 전에 `onDataEnd`가 호출되는 것을 재현했습니다.
- **② 실패 목록** · `unconfirmed`는 `failed`와 `failed_at`을 기록해 실패 목록 조건을 충족하며, 다음 발송에서는 `queued`만 조회합니다.
- **③ 재시도** · 인사 단계의 기한 초과는 `deadline`으로, 끝 표시 뒤 명시적 `554` 거절은 SMTP 오류로 전달되는 것을 확인했습니다. 두 오류 모두 기존 재시도 분기를 따릅니다.
**[TP4303-R10] 높음 · `apps/worker/src/notify/mail-send.ts:38`**  
소켓 쓰기가 밀리면 MIME 스트림의 `end`가 먼저 발생하고 DATA 끝 표시는 Nodemailer 버퍼에 남습니다. 이때 기한이 지나면 서버가 끝 표시를 받지 않았는데도 `failed`로 기록해 재시도를 막습니다. D-148 ⑤에 맞춰 끝 표시를 소켓에 넘기는 시점에 판정을 갱신하고, 그 전에 쓰기가 멈춘 경우 재시도되는지 검증�
`git show --check`는 통과했습니다. 모의 소켓으로 SMTP 분류를 확인했습니다. Vitest는 샌드박스 권한 문제로 시험 본문을 실행하지 못했고, DB 통합 시험은 미실행입니다.
```

## 재리뷰 5 (gpt-6.2-sol · high) — 높음 1(R11) 남음 → D-151 채택 + 303f
```
• 치명 0 · 높음 1 · 중간 0 · 낮음 0
  R10 일부 고침 · DATA 끝 표시가 소켓에 전달되는 시점을 추적하지만, 재시도해도 안전한지는 확정하지 못합니다.
  ① 기한 판정 · 쓰기가 계속 막히면 deadline, 끝 표시 전달 뒤 응답이 없으면 unconfirmed였습니다. 기한 뒤 쓰기가 재개되
  면 deadline으로 처리된 메일도 서버에 전달됐습니다.
  ② 소켓 탐색 실패 · _readableState.pipes에서 소켓을 찾지 못하면 DATA 스트림 종료 후 unconfirmed로 처리됨을 확인했습니
  다.
  ③ 시험 범위 · 실제 Nodemailer로 쓰기 밀림, 전달 뒤 무응답, 554, 인사 단계 기한 초과를 모두 다룹니다. 기한 뒤 쓰기 재
  개는 빠져 있습니다.
  ④ 단언 · 기존 추적 태그와 단언을 유지했습니다(D-094 §6).
  [TP4303-R11] 높음 · apps/worker/src/notify/mail-send.ts:153 · 기한에 deadline을 반환한 뒤 Nodemailer의 socket.end()
  가 대기 중인 DATA 끝 표시를 내보낼 수 있습니다. 쓰기 콜백만 늦춰 서버가 이미 끝 표시를 받은 경우에도 deadline이 반환
  됐습니다. 두 경우 모두 같은 메일을 다시 보낼 수 있습니다(D-148 ⑤). 끝 표시가 전달되지 않았고 취소 후에도 전달될 수
  없음을 확인한 경우에만 재시도하고, 불확실하면 unconfirmed로 기록해야 합니다.
  별도 로컬 SMTP 검증으로 재현했습니다. Vitest는 임시 디렉터리 생성 권한 오류로 시험 본문을 실행하지 못했고, DB 통합
  시험은 미실행입니다.
```
