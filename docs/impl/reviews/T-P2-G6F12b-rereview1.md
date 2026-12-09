치명 0 · 높음 0 · 중간 2 · 낮음 0  
T-P2-G6F12b 재리뷰 1 · 막는 지적 0건 · `outcome: succeeded`

- **TPG6F12B-01 — 안 고쳐짐(POST 멱등 재생에 한함).** 목록·상세·신규 POST·PATCH(변경 없음 포함)는 인증 세션의 `actor.id`로 `model.view`를 판정한 뒤 작업본과 사본을 읽습니다. 범위 밖 일반 응답은 `tables: 0`과 나머지 네 필드의 `null`을 반환합니다. POST 재생 예외는 아래 참고에 적었습니다. [area-work.sql.ts:81](apps/api/src/model-versions/area-work.sql.ts#L81) · [catalog.service.ts:355](apps/api/src/catalog/catalog.service.ts#L355)
- **TPG6F12B-02 — 고쳐짐.** 저장된 본문이 없으면 collab과 같은 순서로 `base_ver` 또는 직전 확정본을 고릅니다. 기준 확정본에도 영역 열람 판정이 적용되고, 기준이 없으면 0입니다. 영역 수와 무관하게 묶어서 조회합니다. [area-work.sql.ts:40](apps/api/src/model-versions/area-work.sql.ts#L40) · [area-work.sql.ts:96](apps/api/src/model-versions/area-work.sql.ts#L96) · [store.ts:67](apps/collab/src/store.ts#L67)
- **TPG6F12B-03 — 고쳐짐.** `modelVersionsSetWork` 조각만 바뀌었고, 지운·없는 영역의 `403 FORBIDDEN_SCOPE`와 없는 버전의 `404 NOT_FOUND`가 구현과 일치합니다. [model-work.openapi.json:16](packages/api-client/contract/fragments/model-work.openapi.json#L16) · [model-versions.service.ts:265](apps/api/src/model-versions/model-versions.service.ts#L265)

**참고**

- **[TPG6F12B-R1-01] 중간.** 생성 권한이 유지된 Admin의 열람 범위가 좁아져도, 같은 멱등 키를 쓰면 저장된 201의 `ownerName`이 재생될 수 있습니다. 기존 재생 경로는 `area.create`만 다시 확인합니다. 재생 응답에도 현재 `model.view`에 따른 필드 처리를 적용하는 편이 사양과 일치합니다. [catalog.service.ts:373](apps/api/src/catalog/catalog.service.ts#L373) · [idempotency.interceptor.ts:174](apps/api/src/common/idempotency.interceptor.ts#L174)
- **[TPG6F12B-R1-02] 중간.** PATCH 시험은 엔터티가 든 작업본과 확정본·제출 사본이 있는 영역을 사용합니다. 범위 밖 POST는 담당자 없이 새 영역을 만들어 `ownerName`이 비워지는지 구별하지 못합니다. 02 시험의 `maxSeq`는 갱신 부재만 확인하므로 체크포인트 부재는 별도 단언이 필요합니다. [model-work.test.ts:333](apps/api/test/integration/model-work.test.ts#L333) · [model-work.test.ts:347](apps/api/test/integration/model-work.test.ts#L347) · [model-work.test.ts:378](apps/api/test/integration/model-work.test.ts#L378)

기존 통합 16건의 기대값은 그대로이며 4건이 추가됐습니다. 라우트 72개는 양쪽 부모가 추가한 연산을 합친 결과입니다. `ad567a0c`의 생성물 두 파일은 OpenAPI 연산 72개와 타입 내보내기에 일치했고 수동 편집 흔적은 없었습니다. 읽기 전용으로 검토했고 생성 명령과 테스트는 실행하지 않았습니다.