# T-P6-303 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, main...c3153763)

치명 1 · 높음 7 · 중간 3 · 낮음 0

T-P6-303 1차 리뷰 · `Jake0415/t-p6-303` · `main...c3153763`

**[TP6303-01] 치명 · [area-life.service.ts:474](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:474)**  
복제 보상은 대상 행이 있으면 삭제를 시도하고 외래 키 위반만 확인합니다. 버전과 Yjs 갱신 이력은 영역 삭제 시 연쇄 삭제되므로, 편집 막기가 풀린 뒤 저장된 사용자 작업도 함께 사라질 수 있습니다. `area_revert` 역시 그 사이의 편집 여부를 확인하지 않고 문서 전체를 비웁니다. D-186 §5에 따라 복제 당시 영역 rev와 문서 순번을 잠금 아래 대조하고, 후속 변경이 있으면 보상을 중단해 실패를 기록해야 합니다.

**[TP6303-02] 높음 · [area-life.service.ts:430](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:430)**  
포트 호출의 응답이 재시도까지 유실되면, collab이 변경을 커밋했어도 API는 막기를 풀고 DB만 보상합니다. 옮기기는 원래 시스템으로 돌아가지만 문서는 대상 시스템 타입과 참조를 유지할 수 있습니다. D-186 §1·§4에 따라 확정 거절과 결과 불명을 구분하고, 같은 요청 키의 커밋 여부를 확인해 완료 또는 문서 되돌림까지 처리해야 합니다.

**[TP6303-03] 높음 · [area-life.service.ts:499](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:499)**  
`recoverAreaDocs`와 `resumeClone`은 같은 대기 작업을 동시에 읽고 각자 `finishDoc`을 실행할 수 있습니다. collab은 묶음만 중복 제거하므로 API 반영 감사가 중복될 수 있고, 한쪽이 성공한 뒤 다른 쪽의 tx2 실패가 성공한 작업을 되돌릴 수도 있습니다. D-186 §5의 복구를 충족하려면 작업 키별로 실행을 직렬화하고, 반영과 보상 직전에 최종 상태를 다시 확인해야 합니다. 동시 복구와 복구·재시도 경합을 검증하는 시험이 필요합니다.

**[TP6303-04] 높음 · [area-life.service.ts:610](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:610)**  
중단된 복제를 이어갈 때 `resumeClone`은 사용자가 이번에 제출한 대상 시스템·이름·`If-Match`를 받지 않습니다. 처리 중인 멱등 키가 오래되면 `decideClaim`은 지문이 달라도 재인수를 허용하므로, 다른 이름이나 대상으로 재제출해도 첫 요청의 복제본을 `201`로 반환할 수 있습니다. T-P6-303b §3과 TP6202-06에 맞게 tx1에 원래 요청의 지문을 남기고 일치할 때만 이어가야 합니다.

**[TP6303-05] 높음 · [area-life.service.ts:401](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:401)**  
편집 막기는 collab 메모리에서 기본 60초 뒤 만료되지만 복구는 기본 120초가 지난 대기 건을 읽으며 막기를 다시 걸지 않습니다. 또한 `hold(on)`이 적용된 뒤 응답만 유실되면 `held`에 등록되기 전이어서 tx1 실패 시 해제가 누락됩니다. D-186 §5의 편집 보호가 복구 중에도 유지되도록 대기 상태와 막기를 연동하고, 결과가 불명인 `hold(on)`도 해제할 수 있게 해야 합니다.

**[TP6303-06] 높음 · [area-doc.ts:102](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/collab/src/batch/kinds/area-doc.ts:102)**  
공통 엔터티가 등록된 원본은 복제 시 `lib: true`가 대상 문서로 복사되고, 공통 검증이 이를 `lib-modified`로 거절합니다. T-P6-303 §1의 복제 경로에서 기존의 정상 문서를 처리할 수 없습니다. D-169의 등록 규칙에 맞게 복제본의 `lib` 처리 방식을 정하고, 등록 엔터티가 있는 원본으로 collab 통합 시험을 추가해야 합니다.

**[TP6303-07] 높음 · [area-doc.port.ts:117](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-doc.port.ts:117)**  
실제 포트는 collab의 `revoked`와 `forbidden`을 모두 `409 area_doc_failed`로 바꿉니다. tx1 이후 세션이나 권한이 회수되면 모두 처리의 `actorGone`이 이를 감지하지 못해 후속 행 처리를 중단해야 하는 TP6202-04 경로를 타지 않습니다. D-186 §5에 따라 보상 후에도 `401 SESSION_REVOKED`와 `403 FORBIDDEN_STALE_PERMISSION`을 유지해야 합니다.

**[TP6303-08] 높음 · [area-life.service.ts:759](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:759)**  
모두 처리에서 복제 확정과 원본 사용 중지가 별도 커밋입니다. 원본 사용 중지 감사가 실패하면 복제본과 반영 감사는 이미 남았는데 결과 행은 `fail`이 되고, 후속 참조 재연결에서도 그 복제본이 빠집니다. 복사 성공 뒤에 원본을 중지하는 순서는 Y-02와 맞습니다. 원본 중지와 그 감사를 복제의 tx2에 넣어 실패 시 D-186의 문서 되돌림과 DB 보상이 함께 적용되도록 해야 합니다.

**[TP6303-09] 중간 · [area-life.openapi.json:279](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/api-client/contract/fragments/area-life.openapi.json:279)**  
모두 처리 계약에는 포트 실패가 최상위 `409 area_doc_failed`로 예시되어 있으나 구현은 해당 영역을 `fail`로 담아 `200`을 반환합니다. API에서 내보낸 OpenAPI에도 새 503 코드만 추가됐으며 포트 전용 오류 예시는 반영되지 않았습니다. T-P6-303b §1에 맞게 실제 응답과 양쪽 계약을 대조해 예시와 설명을 맞춘 뒤 생성물을 갱신해야 합니다.

**[TP6303-10] 중간 · [area-doc.ts:148](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/src/area-doc.ts:148)**  
형식 검사는 같은 속성이 변환 목록에 두 번 나오는 것을 허용합니다. `A → B → C`가 적용되면 되돌림 값이 `A, B` 순으로 저장되고 같은 순서로 복원되어 최종 타입이 `B`가 됩니다. 중복을 입력 단계에서 거절하거나 속성별 최초 변경 전 값만 기록해야 합니다.

**[TP6303-11] 중간 · [area-life.service.ts:484](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:484)**  
DB 보상이 적용되지 않아 `undone: false`인 경우에도 감사 결과는 기본값 `ok`이고 상태는 `reverted`입니다. `port.revert` 자체가 실패하면 그 사실도 애플리케이션 로그에만 남습니다. T-P6-303 §4에 따라 문서 되돌림과 DB 보상의 실제 결과를 감사에 기록하고, 미완료 건이 복구 대상에서 빠지지 않게 해야 합니다.

보고 ③의 오류 메타데이터·OpenAPI·생성물 보완과 관련 시험 수정은 작업 범위에 해당합니다. 리뷰는 읽기 전용으로 수행했습니다. 통합 시험은 메모리 부족으로 미실행 상태이며, 이 리뷰에서도 시험을 실행하지 않았습니다.

- 조정자 판정: 치명 1 · 높음 7 → 수정 1(opus-5-5 medium). 중간 09 · 10 · 11 → F-1813 · F-1814 · F-1815. 통합 시험 미실행(메모리) — 수정 1에서 함께.
