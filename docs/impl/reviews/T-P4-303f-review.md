# T-P4-303f 리뷰

## 리뷰 1 (gpt-6.2-sol · medium) — 통과(중간 1 → F-1422)
```
• 치명 0 · 높음 0 · 중간 1 · 낮음 0
  ① 354 수락 뒤 기한 초과·작업 중지·응답 코드 없는 끊김은 unconfirmed로 기록해 재발송하지 않습니다. 354 전 기한 초과는 재
  시도하고, 554 거절은 기존 분기를 유지합니다.
  ② Nodemailer 10.6.6은 DATA 명령에 5xx가 오면 본문을 pipe하기 전에 오류를 반환합니다. 현재 SMTP 경로에서 end 보조 판정이
  354 전에 실행되는 경로도 확인되지 않았습니다.
  ③ R11의 지연 쓰기를 재개하자 서버가 한 통을 받았고, 발송 결과는 unconfirmed였습니다. 다음 작업 주기의 재발송 방지는 DB
  통합 시험의 단언을 확인했습니다.
  ④ 제품 코드에서 _readableState와 writableLength 의존이 제거됐습니다.
  ⑤ 실제 Nodemailer와 모의 SMTP로 RCPT 무응답, 최종 554, 기한 뒤 쓰기 재개를 확인했습니다. Vitest는 임시 디렉터리 생성 권
  한 오류로 실행하지 못했고, DB 통합 시험은 미실행입니다.
  [TP4303f-01] 중간 · apps/worker/test/notify/mail.test.ts:313 · RCPT 무응답 시험은 서버가 RCPT TO를 받기 전에 기한이 지
  나도 통과합니다. 통합 시험에도 같은 빈틈이 있습니다(apps/worker/test/integration/expiry-mail.test.ts:568). D-151 ②·③의
  경계를 검증하도록 서버가 RCPT TO를 받았고 DATA는 받지 않았음을 단언하세요.
› Ask Codex to do anything
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-106 · Orca 작업 지시 확인
  ← for agents · ? for shortcuts
```
