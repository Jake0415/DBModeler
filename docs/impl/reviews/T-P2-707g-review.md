치명 0 · 높음 1 · 중간 1 · 낮음 0

**[TP707g-01] 높음 · [model-imports.service.ts:620](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707g/apps/api/src/model-imports/model-imports.service.ts:620)**  
문제 — 관계 ID 자체가 `remove`에 있으면 양 끝 엔터티가 모두 남아도 ‘함께 지워지는 관계’에 포함된다. 예를 들어 가져온 두 엔터티를 모두 고쳐 기본값으로 남기고 그 사이의 가져온 관계는 고치지 않으면, 미리 보기는 `remove: 0, relations: 1`을 반환한다. 목업의 요약은 `0, 0`이다.  
근거 — UX 26 §8-1의 확인 요약과 [import-excel.html:727](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707g/docs/ux/mockups/import-excel.html:727)의 `goes`는 선택한 엔터티에 닿은 관계만 센다. collab은 `removeIds`에 직접 들어 있는 관계도 별도로 삭제한다. [restore.ts:49](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707g/apps/collab/src/batch/kinds/restore.ts:49)  
제안 — 요약은 양 끝 중 삭제할 엔터티가 있는 관계만 세고, 현재 삭제 집합은 유지한다. 양 끝을 모두 남기는 사례에서 요약 숫자와 `removeIds`를 각각 단언한다.

**[TP707g-02] 중간 · [model-imports.collab.test.ts:305](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707g/apps/api/test/integration/model-imports.collab.test.ts:305)**  
문제 — 전체 `removeIds` 길이를 비교하던 단언이 엔터티만 세도록 바뀌어, 기존 직급 엔터티의 속성 ID가 잘못 추가돼도 통과할 수 있다. 뒤의 속성 검사는 가져온 사원만 확인한다.  
근거 — 요청 범위의 `removeIds` 보존 조건과 시험 계획 §1 T4.  
제안 — 요약의 엔터티 수는 별도로 확인하고, `removeIds`는 픽스처에서 실제로 삭제할 ID 전체와 비교한다.

`moved`는 삭제 ID 집합을 계속 비교하며, 감사 재생은 이전 기록의 숫자도 저장된 값 그대로 반환한다. 지정된 707g 작업 지시서 파일은 작업 트리에 없어 대화에 제공된 지시를 기준으로 정적 리뷰했다. 테스트는 실행하지 않았다.

**outcome** `failed`