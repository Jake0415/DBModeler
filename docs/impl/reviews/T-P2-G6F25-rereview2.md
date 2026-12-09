치명 0 · 높음 0 · 중간 0 · 낮음 1

`8448e900` 재리뷰 2 통과 · outcome `succeeded`

- **[TPG6F25-R2-01] R1-02 고쳐짐.** `editedGroups`는 같은 `entityId`로 행을 묶고, `entityName` → 같은 ID의 엔터티 행 이름 → 자르지 않은 원래 이름 순으로 표시합니다. `고객`의 `이력.주소`를 고친 사례에서 체크박스 이름은 `고객 지우기`이고, 선택 시 해당 속성 ID가 전달됩니다. [importRules.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/apps/web/src/pages/import-excel/importRules.ts:293) · [Done.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/apps/web/src/pages/import-excel/Done.tsx:155)
- **계약과 BE 확인.** 계약 조각, 서버 계약, OpenAPI 대조 사본, 생성 타입 모두 `entityName`을 선택 문자열로 선언해 필드가 없는 옛 응답도 유효합니다. BE는 현재 모델에서 속성의 소속 엔터티 ID를 찾아 그 이름을 미리 보기와 실행 응답에 채웁니다. 이미 삭제된 엔터티와 그 속성은 `liveIds`에서 빠져 `edited`에 포함되지 않습니다. [계약 조각](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/packages/api-client/contract/fragments/model-imports.openapi.json:4251) · [생성 타입](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/packages/api-client/src/generated/types.gen.ts:2628) · [model-imports.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/apps/api/src/model-imports/model-imports.service.ts:467)
- **[TPG6F25-R2-02] 참고 · 낮음.** `Done` 인터페이스에 삭제된 `entities` 필드를 설명하는 주석이 남아 있습니다. 해당 주석을 제거하면 현재 구조와 일치합니다. [ImportExcelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/apps/web/src/pages/import-excel/ImportExcelPage.tsx:45)

`git diff --check '8448e900^' 8448e900` 종료 코드 0. 회귀 테스트의 단언을 읽어 확인했으며 테스트는 실행하지 않았습니다.