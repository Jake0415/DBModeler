# D-133 T-P4-102 — api-client 계약 시험 3개에 org 항목 더하기 허락

- 일시: 2026-12-13(KST). 근거: T-P4-102 작업자 질문(msg_4650e15baa07), D-130 ①과 같은 예외, 위임 모드.
- 사후 검토용 — progress ‘확인 필요’에 올림.

## 결정
1. **102(BE)가 packages/api-client/test의 3개 시험 파일에 org 항목만 더한다** — real-contract.test.ts(세션 전용 operation 목록에 org 4개 · 매개변수 requestId · If-Match · Idempotency-Key 허용), dict-fragment.test.ts(‘목록에 있는데 문서에 없음’ 허용 목록에 org 4개), catalog-fragment.test.ts ST-R02(org 조각 x-adds-to adminRequest 합치기). 101 계약 변경의 직접 결과이고 공용 패키지의 **시험 기대값**만 바뀐다(계약 · 생성물 · 권한표 변경 없음). 기존 항목 · 단언은 줄이지 않는다(D-094 §6).
2. rules highRoleGate가 ‘전체’로 넓힐 때 applyNow.systems를 빈 목록으로 주는 문제 — 102는 iam에서 지금 담당을 유지하도록 막고, rules 수정은 계약 몫으로 F-1366.

## 되돌리기
- 1: 세 시험 파일의 더한 줄만 되돌리면 된다(그러면 G4 api-client 시험 3건 빨강).
