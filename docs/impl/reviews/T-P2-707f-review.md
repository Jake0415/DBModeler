치명 0 · 높음 2 · 중간 2 · 낮음 0

**[TP2707f-01] 높음 · [packages/model-doc/src/import-build.ts:170](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/packages/model-doc/src/import-build.ts:170)**  
문제 — 부모만 지웠다가 다시 가져오면 기존 자식과 함께 지워졌던 관계가 삭제 상태로 남는다. 자식이 파일에 없거나 ‘건너뜀’이면 `placed`에 없어서 관계 복구 후보에 들어가지 않는다.  
근거 — F-501의 `keepBack`, `import-excel.html:549–554`, `assets/app.js:2128–2133`. 목업은 함께 지운 관계의 양 끝과 FK 속성이 유효하면 기존 ID를 유지한다.  
제안 — 되살린 엔터티와 같은 삭제 묶음의 관계도 확인한다. 유효한 관계는 기존 ID로 복구하고 새 가져오기 묶음에 기록한다. 부모만 되살리는 시험을 추가한다.

**[TP2707f-02] 높음 · [apps/collab/src/batch/kinds/import-excel.ts:83](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/apps/collab/src/batch/kinds/import-excel.ts:83)**  
문제 — 빌더가 기존 관계의 `kind`, `opt`, `card`를 덮어쓰지만 collab의 동시 편집 검사에는 해당 관계 ID가 없다. 미리보기 이후 그 관계만 편집되면 재검토 없이 변경을 덮어쓸 수 있다.  
근거 — 백엔드 아키텍처 §13.1의 동료 편집 보호와 `batch/tx.ts:118–124`. 검사는 `watch`에 등록된 ID의 변경 이력만 조회한다.  
제안 — 기존 ID를 재사용하는 관계를 동시 편집 검사에 포함하고, 미리보기 이후 관계만 바뀐 경우 재검토를 반환하는지 단언한다.

**[TP2707f-03] 중간 · [packages/model-doc/src/import-build.ts:219](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/packages/model-doc/src/import-build.ts:219)**  
문제 — 살아 있는 동일 관계는 조회에서 제외된다. 그런 관계가 있는 상태에서 같은 부모·자식·FK 짝을 적용하면 지운 사본이 되살아나거나 새 관계가 추가돼 중복이 생긴다.  
근거 — `docs/ux/26-erd-excel-import.md:156`의 동일 관계 판정. 빌더는 지운 관계만 찾으며, 구조 검사도 동일한 FK 짝의 중복을 검사하지 않는다.  
제안 — 살아 있는 동일 관계를 먼저 확인해 건너뛰고, 기존 관계의 `imp`와 새 묶음의 취소 대상이 그대로인지 단언한다.

**[TP2707f-04] 중간 · [apps/collab/test/integration/batch.import.test.ts:351](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/apps/collab/test/integration/batch.import.test.ts:351)**  
문제 — 통합 시험은 실제 클라이언트 Y.Doc의 관계 ID, FK 짝, 삭제 묶음을 단언한다. 다만 두 번째 취소에 `removeIds`를 직접 넣고, DB에서는 순번만 읽는다. 저장된 `created_ids`에서 관계가 빠져도 엔터티 삭제가 관계를 연쇄 삭제하므로 시험이 통과할 수 있다.  
근거 — `docs/ux/26-erd-excel-import.md` §8-1과 `model-imports.service.ts:447–460`. 실제 API는 DB에 저장된 묶음 항목으로 취소 대상을 계산한다.  
제안 — 두 번째 묶음의 `created_ids`와 Y.Doc의 `imp`, 취소 후 `undone_by`와 묶음 상태를 단언한다.

새 영역은 빈 Y.Doc에서 시작하므로 기존 관계 복구 분기에 들어가지 않는다. 지정된 diff를 정적으로 검토했고 `git diff --check`는 통과했다. 시험은 실행하지 않았다. `T-P2-707f.md`는 작업 트리에서 찾을 수 없어 채팅 지시와 확인 가능한 사양을 기준으로 삼았다.

**결과 `failed`**