# T-P4-G6S9 리뷰 기록

## 리뷰 1 (gpt-6.2-sol medium, 1be6d5c1)
• 치명 1 · 높음 4 · 중간 2 · 낮음 0
  [TP4G6S9-01] 치명 · apps/worker/src/notify/handlers.ts:34 · 영역 편집 권한만 있는 모델러에게 열람 불가 결재 문서의 번호
  와 반영 상태가 노출됩니다. 설계 §13.2에 따라 문서 열람권이 있는 수신자에게만 문서 번호와 상태를 표시하세요.
  [TP4G6S9-02] 높음 · apps/worker/src/notify/context.ts:78 · 사용 중지 영역에도 MD-43 알림이 발송되어 읽기 전용 화면으로
  안내합니다. a.off가 참인 영역을 제외하고 통합 시험에 추가하세요.
  [TP4G6S9-03] 높음 · e2e/behaviors/p4-g6s6-notify-cand.spec.ts:87 · 예상 수신자에게 메일이 도착하자마자 한 번만 조회해
  이후 발송된 결재선 밖 메일을 놓칩니다. 해당 발송 작업이 모두 끝난 뒤 전체 수신자를 비교하세요(MD-27, D-094 §6).
  [TP4G6S9-04] 높음 · e2e/behaviors/p4-204-mypage.spec.ts:493 · BH-_shell-077 태그는 남아 있지만 기본 밀도는 data-density
  만 확인해 저장 후 실제 높이가 36px이 아니어도 통과합니다. 다른 화면으로 이동한 뒤 --row가 36px인지 확인하세요.
  [TP4G6S9-05] 높음 · docs/impl/03-test-plan.md:111 · 작업자 보고의 dict.service.ts·dict.sql.ts 파일 커버리지는 58%·53%로
  G1 기준 80%에 미달합니다. 누락된 분기를 검증해 파일별 결과를 제출하세요.
  [TP4G6S9-06] 중간 · apps/api/src/dict/dict.sql.ts:146 · 탭이 붙은 -는 목록과 집계에서 표기 없음으로 처리되지만 org=- 필
  터에서 빠집니다. SQL의 공백 정규화를 normalizeOrg와 맞추세요.
  [TP4G6S9-07] 중간 · apps/worker/src/notify/context.ts:73 · 같은 이름의 단어·용어 후보가 같은 영역에서 함께 반영되면 한
  건으로 집계됩니다. 후보 ID를 기준으로 중복 위치를 제거하고 건수를 계산하세요.
  1be6d5c1만 정적 리뷰했습니다. dict.service.ts:405의 내용과 UTF-8·LF를 확인했고 git diff --check를 통과했습니다. 변경된
  E2E에 직접 DB 쓰기는 없으며, 시험은 재실행하지 않았습니다.

판정: 치명 01 · 높음 02 ~ 04 → 수정 1(opus-5-5 medium). 높음 05(파일 커버리지 58% · 53%)는 조정자 판정 — 큰 기존 파일은 바꾼 줄 커버리지로 본다(바꾼 줄 덮임, 작업자 보고). 중간 06 · 07 → F-1527 · 1528.
