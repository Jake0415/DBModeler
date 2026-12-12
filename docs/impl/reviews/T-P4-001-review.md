# T-P4-001 리뷰

## 리뷰 1(gpt-6.2-sol · medium) — d7abc4aa · f02cf95e

```
• 치명 0 · 높음 3 · 중간 2 · 낮음 0
  [TP4001-01] 높음 · packages/rules/src/dict-search.ts:171
  match=list를 기존 API 파서가 즉시 허용하지만, 검색 계획은 검색어를 버리고 mode: 'all'을 반환합니다. 현재 API는 그대
  로 전체 목록을 페이지로 잘라 반환하므로 검색어와 무관한 코드와 건수가 나옵니다.
  근거는 BH-std-common-005·008과 apps/api/src/dict/dict.query.ts:105, dict.sql.ts:290입니다. 칸별 필터를 총건수 계산과
  페이지 나누기 전에 적용하는 변경과 함께 match=list를 활성화하세요.
  [TP4001-02] 높음 · packages/api-client/contract/fragments/dict.openapi.json:882
  commonCodeSummary의 모집단이 공통 코드 전체로 정의돼 있습니다. DB는 공통 출처 코드에도 시스템 전용 범위를 허용하고,
  기존 목록은 열람할 수 없는 시스템의 전용 코드를 숨깁니다. 계약대로 전체를 집계하면 숨긴 코드가 소관기관별 건수와 전
  체 건수에 반영됩니다.
  근거는 packages/db/src/schema-dict.ts:225와 apps/api/src/dict/dict.sql.ts:142의 조회 범위 규칙입니다. 먼저 호출자의
  열람 범위를 적용하고, 그 결과를 검색어·소관기관·원문 조건과 무관하게 집계한다고 명시하세요.
  [TP4001-03] 높음 · packages/domain/src/dict-batch.ts:409
  narrowed가 실제 내려받은 범위와 어긋납니다. 기존 다운로드는 scope=org에도 검색어를 적용하지만 새 함수는 전체 범위로
  판정합니다. 반대로 일반 편집용 다운로드에서 실제로 적용하지 않은 filters 키도 좁힌 범위로 판정합니다. 이 값으로 비교
  ·신청 제외 여부를 정하므로 기준본 밖 행 처리와 배너가 함께 틀릴 수 있습니다.
  근거는 BH-excel-import-052와 apps/api/src/dict-batch/dict-batch-files.ts:289, :301입니다. 다운로드에 실제 적용된 조
  건을 기준으로 범위를 기록하고, 기존 기준본을 해석할 때도 당시 다운로드 동작을 반영하세요.
  [TP4001-04] 중간 · packages/api-client/test/p4-001-contract.test.ts:167
  범위 거부 시험은 예시 응답의 systemCode를 함수 입력으로 다시 넘깁니다. 요청과 다른 유효 코드가 응답에 들어가도 통과
  하며, 기존 판정 시험은 거부 코드까지만 확인합니다.
  D-123 ⑤에 맞춰 서버 연결 작업의 검증 조건에 상태·코드·응답 필드 일치, 요청값 그대로 반환, 영역 거부 시 필드 생략을
  명시하세요.
  [TP4001-05] 중간 · packages/domain/test/messages-mockup.test.ts:71
  토스트가 storage 처리기 밖으로 옮겨져도 등록문 뒤 10줄 안에 있으면 시험이 통과합니다. D-094 결정 ⑥에 맞춰 식별자로
  처리기를 찾고, 그 함수 본문 안에 토스트가 있는지 확인하세요.
  main...HEAD 정적 리뷰와 `
```

판정: 01 · 02 · 03 → 수정 1. 04 · 05 → F-1297 · F-1298.
