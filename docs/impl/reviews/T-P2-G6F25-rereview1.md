치명 0 · 높음 1 · 중간 1 · 낮음 0

`214df0a3` 재리뷰 결과 `failed` — 높음 회귀 1건, 참고 1건.

- **[TPG6F25-R1-01] 고쳐짐.** 제출 사본 묶음 머리에 엔터티명·테이블명의 전 값이 표시됩니다. 비교 창은 이름·물리명·설명만 바뀐 경우 각각 실제 전후 값을 표시합니다. [SnapItemsTab.tsx:155](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/apps/web/src/pages/approvals/model/SnapItemsTab.tsx:155) · [modelDocRules.ts:150](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/apps/web/src/pages/approvals/model/modelDocRules.ts:150)
- **[TPG6F25-R1-02] 안 고쳐짐 · 높음(회귀).** `고객`과 `고객.이력`을 가져온 뒤 `고객`의 `이력.주소` 속성만 고치면 서버 이름은 `고객.이력.주소`입니다. 기존에는 `고객`으로 표시됐지만, 이번 수정은 가장 긴 접두사인 `고객.이력`을 고릅니다. 체크박스에는 `고객.이력 지우기`가 표시되지만 선택하면 `고객`의 속성 ID가 전송됩니다. 목업 `import-excel.html:734–735`에 맞춰 `entityId`로 이름을 확인하고, 확인할 수 없으면 서버가 준 전체 이름을 유지해야 합니다. [model-imports.service.ts:483](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/apps/api/src/model-imports/model-imports.service.ts:483) · [importRules.ts:296](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/apps/web/src/pages/import-excel/importRules.ts:296) · [Done.tsx:155](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/apps/web/src/pages/import-excel/Done.tsx:155)
- **[TPG6F25-R1-04] 고쳐짐.** 같은 엔터티의 고친 속성 두 개를 표와 요약에서 한 행으로 셉니다. [Done.tsx:26](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/apps/web/src/pages/import-excel/Done.tsx:26)
- **[TPG6F25-R1-06] 참고 · 중간.** 속성 논리명만 바뀌어도 비교 창은 기존과 같이 컬럼명과 타입을 반복 표시합니다. 목업은 논리명 변경을 별도 행에 표시합니다. [modelDocRules.ts:155](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/apps/web/src/pages/approvals/model/modelDocRules.ts:155) · [assets/app.js:1775](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f25/docs/ux/mockups/assets/app.js:1775)

`git diff --check` 통과. 코드와 목업을 대조했으며 테스트는 실행하지 않았습니다.