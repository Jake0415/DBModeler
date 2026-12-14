# T-P4-G6P 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 4ae4cc3c · ad073555) — 통과(중간 1 → F-1436)
```
• 치명 0 · 높음 0 · 중간 1 · 낮음 0
  [TP4G6P-01] 중간 · apps/worker/test/notify/mail.test.ts:325 · apps/worker/test/integration/expiry-mail.test.ts:580
  F-1422의 두 시험은 서버가 받은 줄의 앞 네 글자만 기록합니다. RCPT로 시작하는 잘못된 명령도 무응답 처리되므로, 실제
  RCPT TO를 받지 않아도 기한 오류와 DATA 미수신 단언이 모두 통과할 수 있습니다. D-151 ②·③ 경계를 검증하도록 명령 줄을
  보존하고 RCPT TO 수신과 DATA 미수신을 단언하세요.
  • F-1414는 /auth/me의 HTTP 200과 pwChangeRequired: false를 명시적으로 확인합니다.
  • F-1417은 창 안으로 초기 포커스가 이동한 뒤 칩을 클릭하고, 기존 필터·포커스·적용 단언과 추적 태그를 유지합니다.
  • F-1423은 pg_locks와 pg_blocking_pids로 앱 연결이 시험에서 건 잠금에 대기하는 것을 확인한 뒤 세션을 삭제합니다.
  • F-1424는 운영 등록명·cron·DB 예약을 모두 확인한 뒤 핸들러를 실행합니다.
  ad073555까지 정적 검토했습니다. 변경은 시험 파일 6개에 한정됐고 git diff --check는 통과했습니다. 시험 재실행은 하지
  않았으며 RED→GREEN 기록과 F-1417의 5회 반복 결과는 확인하지 못했습니다.
```
