치명 0 · 높음 4 · 중간 2 · 낮음 0

**결과** `failed`

**[TPG6F19-01] 높음 · `apps/api/src/approvals/approvals.service.ts:354`**  
신청 영역의 `model.view` 검사가 트랜잭션 안에만 있습니다. 가드와 `assertCreateScope`는 `dict.request`만 확인하므로, 영역 열람 권한이 회수되거나 영역이 삭제·중지된 뒤에도 같은 멱등 키로 저장된 `201`이 재생됩니다. 설계 §4의 가드·서비스 이중 검사와 F-735의 `400 VALIDATION_FORMAT`, `field: area` 요구에 어긋납니다. 재생 전에도 같은 영역 검사를 적용하고, 권한 회수 뒤 응답 상태·코드·필드를 단언하는 회귀 시험을 추가해야 합니다. `apps/api/src/common/idempotency.interceptor.ts:175`

**[TPG6F19-02] 높음 · `apps/api/src/model-imports/std-est.ts:60`**  
고유 컬럼 논리명마다 SQL 바인드 매개변수를 만들고 `active` 조건에도 하나를 씁니다. 고유명이 65,535개면 PostgreSQL의 매개변수 한도를 넘겨 계획 조회가 실패합니다. 이 입력은 제품의 엑셀 100,000행 한도 안에 있습니다. 이름 배열을 단일 매개변수로 넘기고 경계 입력에서 계획 응답을 확인해야 합니다. `packages/domain/src/intake.ts:150`

**[TPG6F19-03] 높음 · `apps/api/src/std-align/std-align.service.ts:132`**  
연결 문서의 진행 상태와 열람 권한은 확인하지만, 문서에 행과 같은 이름·종류의 미반려 추가 항목이 있는지는 확인하지 않습니다. 새 시험도 속성 용어 `배송고객`만 넣은 문서 번호를 엔터티 `g2`에 기대합니다. D-057 §2의 연결 판정을 재사용하고, 유효한 엔터티 연결과 종류 불일치·항목 반려를 각각 단언해야 합니다. `apps/api/test/integration/std-align.test.ts:759`, `packages/rules/src/std-judge.ts:100`

**[TPG6F19-04] 높음 · `packages/rules/src/std-align.ts:120`**  
엔터티의 `T-DONE + apply_term`은 물리명과 용어 ID만 반영합니다. 완료된 `reqDoc`가 남아서 재판정해도 `T-DONE`이고, 화면의 승인 완료 띠에 같은 행이 다시 뜹니다. 목업은 승인된 엔터티의 신청 연결을 지웁니다. 이 조합에서 연결을 해제하고, 반영 후 엔터티 행이 승인 완료 목록에서 빠지는지 검증해야 합니다. `packages/domain/src/std-align.ts:195`, `docs/ux/mockups/model.html:2750`, `apps/web/src/pages/standardize/StandardizePage.tsx:323`

**[TPG6F19-05] 중간 · `apps/api/src/model-imports/std-est.ts:30`**  
계획을 조회할 때마다 사전 미일치 컬럼별로 전체 단어 맵과 정렬 목록을 다시 만듭니다. 같은 논리명이 반복되어도 비용이 그대로 누적됩니다. 목업처럼 분해용 목록을 한 번 만들고, 같은 논리명의 분해 결과를 재사용하는 편이 적절합니다. `packages/rules/src/dict-check.ts:216`, `docs/ux/mockups/assets/app.js:1618`

**[TPG6F19-06] 중간 · `apps/api/src/model-imports/std-est.ts:20`**  
파일 전체가 막혀도 개별 테이블의 `add`·`revive`는 남을 수 있어 `commitGate: blocked`와 `stdEst.cols > 0`이 함께 반환됩니다. 목업은 전체 막힘이면 가져올 컬럼을 0개로 표시합니다. 전체 막힘에서는 컬럼 분해를 생략하고 0개를 반환하는지 검증해야 합니다. `packages/rules/src/model-def-plan.ts:276`, `docs/ux/mockups/import-excel.html:488`

0020의 SQL·스키마·스냅샷은 사전 문서의 `area IS NULL` 조건만 제거하며 저널 연결도 일치합니다. D-082의 되돌리기는 사전 문서의 `area`를 비운 뒤 0021에서 원래 제약을 복원하는 방식입니다. 두 커밋을 정적으로 검토했으며 시험과 마이그레이션은 실행하지 않았습니다.