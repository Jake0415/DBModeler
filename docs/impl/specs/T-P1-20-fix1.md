역할: 계약 담당(scripts)
작업: T-P1-20 수정 1 — 리뷰 높음 4건(TP120-01 ~ 04)
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
기준: docs/impl/decisions/D-022-test-record-deferred-fixme.md · 리뷰 원문 D:/project/r20.txt
원칙: 보류는 **좁게**. 조건 하나라도 확인할 수 없으면 건너뜀(실패) 쪽으로 간다.

1. TP120-01: 현재 단계는 이렇게 정한다. --phase가 있으면 그 값을 쓴다. 없으면 progress 작업 표에서 그 작업 행의 ‘단계’ 열을 읽는다(행 ID 정확히 일치). 행이 없거나 열을 해석할 수 없으면 P1이다. 작업 ID 문자열에서 단계를 추정하지 않는다.
2. TP120-02: 배정은 trace:check와 같은 근거로 읽는다(assign.json + 추적표). requirements.json이 assign.json · 추적표 지문과 맞지 않으면(오래됨) 보류를 하지 않는다. 배정 작업 ID가 progress에 없어도 보류를 하지 않는다. trace-lib에 이미 있는 지문 · 검증 함수를 쓴다.
3. TP120-03: 보류는 Playwright 결과 상태가 실제로 skipped이고 건너뛴 이유가 fixme 주석인 시도만 대상으로 한다. 실패 · 중단 · 시간 초과 결과나 skip 주석이 함께 있으면 보류가 아니다. 섞인 결과 시험을 넣는다.
4. TP120-04: 보류는 MS(목업 상태) 행만 대상으로 한다. 그 밖의 종류(BH · S · R 등)는 뒤 단계 배정 fixme라도 건너뜀이다.
5. TDD로 각 RED → GREEN.
6. 검증: tsc · eslint · vitest · trace:test → test:record(수정1). 판정은 계속 ‘통과’(보류 75)여야 한다.
후속(고치지 않음): TP120-05(check-ignore 비정상 종료 시 stdout 사용) → F-255. 같은 함수를 고치다 자연히 맞춰지면 해도 된다.
