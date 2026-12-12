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

## 재리뷰 1(gpt-6.2-sol · medium) — ac1b9b08

```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  ac1b9b08 재리뷰 결과입니다.
  • TP4001-01 고침. planSearch가 list.q에 검색어를 보존합니다. 현재 API의 기본 파서는 match=list를 VALIDATION_FORMAT으로
    거부하며, 계약에 칸별 검색을 총건수 계산과 페이지 분할 전에 적용하도록 명시했습니다. dict-search.ts (packages/rules/
    src/dict-search.ts:178) · dict.query.ts (apps/api/src/dict/dict.query.ts:81) · API 계약 §4-11 (docs/arch/05-api-
    contract.md:304)
  • TP4001-02 일부. 행에 범위 정보가 있으면 숨긴 시스템의 전용 코드가 모든 집계에서 빠집니다. 입력 타입에서 범위 정보를
    생략할 수 있는 문제는 아래 후속 지적에 남겼습니다. dict-search.ts (packages/rules/src/dict-search.ts:359)
  • TP4001-03 일부. 새 applied 기록은 실제 적용 조건을 반영하고, 예전 기록의 scope=org 검색어도 올바르게 해석합니다. 예전
    기록의 filters.ids 해석에 회귀가 있습니다. dict-batch.ts (packages/domain/src/dict-batch.ts:418)
  [TP4001-R1] 높음 · packages/domain/src/dict-batch.ts:437
  일반 편집용 다운로드는 요청의 filters를 기준본에 저장하지만 항목 ID 필터는 적용하지 않습니다. 수정 후에는 예전
  scope=org 기준본에도 filters.ids 배열만 있으면 narrowed=true가 됩니다. 수정 전에는 같은 기록이 false였습니다. 이 기준본
  에 applyScope를 적용하면 실제로 기관 사전 전체를 내려받았어도 기준본에 없는 기존 항목이 비교·신청에서 제외될 수 있습니
  다. 예전 기록은 반영본으로 확인되는 경우에만 filters.ids를 적용 조건으로 해석하고, 일반 다운로드에서 무시한 ids 배열을
  회귀 테스트에 추가하세요. 범위 판정 (packages/domain/src/dict-batch.ts:437) · 일반 다운로드 경로 (apps/api/src/dict-
  batch/dict-batch-files.ts:281) · BH-excel-import-052 (docs/impl/trace/behaviors/excel-import.json:519)
  [TP4001-R2] 중간 · 후속 · packages/rules/src/dict-search.ts:360
  hideSystems는 필수지만 행의 scope와 targetSystem은 선택입니다. 후속 BE에서 집계용 조회에 이 두 칸을 빠뜨려도 타입 검사
  를 통과하며, 도우미는 해당 행을 열람 가능한 코드로 집계합니다. 현재 제품 호출부는 없습니다. 계약의 열람 범위를 보장하도
  록 행의 범위를 필수로 받고, 시스템 전용 행에는 시스템 코드도 필수로 받으세요. 집계 함수 (packages/rules/src/dict-
  search.ts:359) · [응답 계약]
```

- R1(이번 수정이 만든 회귀, 높음) → 수정 2. R2(중간) → F-1305.

## 재리뷰 2(gpt-6.2-sol · medium) — 3fc7b80f

```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
  TP4001-R1 — 고침. 커밋 3fc7b80f는 예전 기록의 filters.ids를 scope=filter이고 저장된 파일명이 _반영본.xlsx로 끝날 때
  만 적용합니다. 서버는 반영본에 이 접미사를 붙이고 일반 편집용 기준본에는 _기준.xlsx를 붙이므로 두 경로가 구분됩니다.
  검색어 적용과 새 기록의 applied 우선 처리도 유지됩니다. 범위 판정 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-108/
  packages/domain/src/dict-batch.ts:432) · 서버 파일명 생성 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-108/apps/
  api/src/dict-batch/dict-batch-files.ts:275)
  기본 Vitest 워커가 EPERM으로 시작하지 못해 스레드 풀로 재실행했고, 일반 기준본과 반영본의 회귀 사례를 포함한 p4-
  001.test.ts 10개가 모두 통과했습니다. 재리뷰 범위에서 새 지적은 없습니다. 회귀 시험 (/C:/Users/ysh/orca/workspaces/
  DBModeler/t-p3-108/packages/domain/test/p4-001.test.ts:76)
```

- 통과 → 병합.
