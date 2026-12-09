치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- **TPG6F21-R1-01 · 고쳐짐.** 적용과 참조 복사는 원본 `ctx.areas`에서 속성을 읽습니다. 050 통합 시험은 적용 뒤 참조 엔터티의 타입이 `V`인지 확인합니다. [model-imports.service.ts:351](apps/api/src/model-imports/model-imports.service.ts#L351) · [model-imports.service.ts:408](apps/api/src/model-imports/model-imports.service.ts#L408) · [model-imports.test.ts:585](apps/api/test/integration/model-imports.test.ts#L585)
- **TPG6F21-R1-02 · 고쳐짐.** `relAreas`로 관계 타입을 판정하고, `fileDiff`는 영역 ID·출처·엔터티 ID로 짝지은 원본에서 다시 계산합니다. 기존 일치 대상과 순서는 유지됩니다. API 재계획과 worker 첫 계획 모두 `planModelDefCtx`를 거치며, 다른 제품 호출처는 없습니다. API와 worker의 공통 계획 코드가 일치합니다. [API plan-context.ts:97](apps/api/src/model-imports/plan-context.ts#L97) · [worker plan-context.ts:81](apps/worker/src/intake/plan-context.ts#L81)
- **TPG6F21-R1-03 · 고쳐짐.** 056 통합 시험은 확정본이 없는 부모를 `asReference`로 선택해 재계획한 뒤에도 `take: false`와 `REF_OTHER_UNAVAILABLE`이 유지되는지 확인합니다. [model-imports.test.ts:622](apps/api/test/integration/model-imports.test.ts#L622)

**outcome `succeeded`** · `bea0f53e`와 관련 호출부를 정적으로 검토했습니다. 이번 재리뷰에서 테스트는 실행하지 않았습니다.