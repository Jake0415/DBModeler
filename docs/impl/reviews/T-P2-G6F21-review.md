치명 0 · 높음 2 · 중간 1 · 낮음 0

[TPG6F21-01] 높음 · `apps/api/src/model-imports/plan-context.ts:151`  
문제: 변환된 확정본 속성이 가져오기 적용에도 전달됩니다. 원본 타입이 `V`인 부모를 참조로 가져오면 새 영역과 기존 영역의 참조 엔터티에 `VARCHAR2`가 저장됩니다.  
근거: `model-imports.service.ts:351`, `:408`의 확정본이 `packages/model-doc/src/import-build.ts:163`의 저장값으로 이어집니다. 목업 `import-excel.html:582`는 원본 속성의 타입을 그대로 복사합니다.  
제안: 관계 타입 판정에만 물리 타입을 사용하고, 적용에는 원본 속성을 전달합니다. 050 통합 시험에서 적용 후 참조 엔터티의 타입도 확인합니다.

[TPG6F21-02] 높음 · `apps/api/src/model-imports/plan-context.ts:150`, `apps/worker/src/intake/plan-context.ts:134`  
문제: 작업본을 변환한 뒤 `fileDiff`를 계산해, 모델 `V(10)`과 파일 `VARCHAR2(10)` 사이의 타입 차이 표시가 사라집니다. 길이까지 다르면 기존 타입 차이가 길이 차이로 바뀝니다.  
근거: 목업 `import-excel.html:296`과 `packages/rules/src/model-def-plan.ts:93`은 모델과 파일의 타입 이름을 직접 비교합니다.  
제안: `fileDiff`는 원본 타입으로 계산하고, FK 타입 계열을 비교할 때만 매핑을 적용합니다.

[TPG6F21-03] 중간 · `apps/api/test/integration/model-imports.test.ts:587`  
문제: 056은 부모 후보와 `REF_OTHER_UNAVAILABLE` 사유를 확인하지만, 참조로 선택해도 관계가 채택되지 않는지는 확인하지 않습니다. 기본 선택이 비어 있으면 선택 처리에서 `ok` 검사를 빠뜨려도 현재 `take: false` 단언은 통과합니다.  
근거: `packages/rules/src/model-def-plan.ts:261`과 목업 `import-excel.html:393–394`.  
제안: 해당 부모를 `asReference`에 넣어 재계획한 뒤에도 `take: false`와 경고 코드가 유지되는지 확인합니다.

**outcome `failed`** · 표준 적용이 기록한 `V`에서 `REF_TYPE_UNKNOWN`이 발생하는 경로를 확인했습니다. worker와 API는 같은 변환을 사용하며, 050은 첫 계획과 재계획을 모두 확인합니다. 다른 시스템 후보 제외와 확정본 없는 부모의 경고 분기는 유지됩니다. 지정 커밋을 정적으로 검토했으며 시험은 실행하지 않았습니다.