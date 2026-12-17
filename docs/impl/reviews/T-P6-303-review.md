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

## 재리뷰 1 (gpt-6.2-sol · medium, c3153763..d44bf92f)

치명 0 · 높음 5 · 중간 2 · 낮음 0

T-P6-303 재리뷰 1에서 `c3153763 → d44bf92f` 변경분을 정적으로 검토했습니다. 메모리 제약으로 시험은 실행하지 않았습니다.

**막는 지적**

- **[TP6303-RR1-01] 높음 · `area-life.service.ts:459` · TP6303-02 잔존.** 첫 포트 호출에서 옮기기 묶음이 커밋되고 응답이 유실된 뒤, 같은 키 재요청이 세션 회수로 `revoked`를 받으면 API는 문서 되돌림 없이 DB만 원래 시스템으로 보상합니다. 작업본의 타입과 참조는 대상 시스템 기준으로 남습니다. D-186 §1·§4 및 수정 지시서 2·7항에 따라, 앞선 시도의 결과가 불명이거나 대기 건을 재처리할 때는 같은 키의 커밋 여부를 확인하고, 이미 반영됐다면 문서 되돌림 결과에 맞춰 DB를 보상하면서 401·403을 유지해야 합니다. [포트 재시도](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-doc.port.ts:134) · [서비스 보상 분기](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:459)
- **[TP6303-RR1-02] 높음 · `batch/kinds/area-doc.ts:45` · TP6303-02 잔존.** 되돌림 표시는 원래 묶음이 없을 때만 조회합니다. 원래 묶음과 `area_revert`가 모두 커밋된 뒤 되돌림 응답이 유실되면, 복구는 원래 묶음의 성공 응답을 받아 이미 원복된 문서를 `done`으로 기록할 수 있습니다. D-186 §4·§5에 따라 되돌림 표시를 원래 성공보다 우선하고, API가 이 상태에서 DB 보상을 이어가도록 해야 합니다. [Collab 재응답](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/collab/src/batch/kinds/area-doc.ts:45)
- **[TP6303-RR1-03] 높음 · `area-life.service.ts:531` · 수정 1 회귀.** 키별 잠금이 API DB 풀의 연결을 점유한 상태에서 `docFinal`, tx2, 보상이 같은 풀에서 별도 연결을 구합니다. 서로 다른 키의 작업이 기본 풀 10개 연결을 모두 점유하면 각 작업은 두 번째 연결을 기다리고, 다른 API 요청도 연결을 얻지 못합니다. 수정 지시서 3항의 키별 직렬화를 유지하면서 잠금 연결을 요청 풀과 분리하거나, 잠금을 보유한 구간에서 두 번째 연결이 필요 없도록 구성해야 합니다. [키 잠금](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:531) · [기본 풀 크기](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/src/index.ts:200)
- **[TP6303-RR1-04] 높음 · `area-life.service.ts:750` · TP6303-05 부분 해결.** 자동 복구는 hold를 갱신하지만 같은 키로 복제를 이어가는 경로는 일반 `finishClone`으로 들어갑니다. Collab 재시작이나 만료로 hold가 사라졌으면 편집이 열린 채로 작업본 복사를 재시도합니다. D-186 §5① 및 수정 지시서 5항에 따라, 대기 복제의 같은 키 재시도도 잠금 아래 최종 상태를 확인한 뒤 포트 호출 전에 hold를 갱신해야 합니다. [복제 재시도](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:750) · [hold 갱신 조건](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:449)
- **[TP6303-RR1-05] 높음 · `area-life.service.ts:632` · TP6303-08 부분 해결.** 정상 요청은 복제 반영 감사와 원본 중지를 tx2에 함께 넣습니다. 하지만 원본 중지 의도가 메모리 콜백에만 있어 tx1 뒤 프로세스가 중단되면 복구는 `offOriginals`를 적용할 수 없습니다. 복제본과 반영 감사는 확정되고 원본은 활성 상태로 남습니다. 수정 지시서 8항과 D-186 §3·§5에 따라 대기 기록에 중지 의도를 남기고, 복구에서도 같은 tx2 동작을 적용하거나 복제를 보상해야 합니다. [복구 호출](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:632) · [원본 중지 콜백](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:878)

**후속**

- **[TP6303-RR1-06] 중간 · `collab/test/integration/area-doc-303.test.ts:89`.** 묶음 뒤 편집이 있으면 되돌림을 409로 거절하는 기대값은 TP6303-01에 맞습니다. 다만 기존 hold 해제 검증을 `area_revert` 뒤로 옮겨, `area_retype` 커밋이 hold를 풀지 않아도 시험이 통과할 수 있습니다. `area_revert` 전에 같은 키의 `moving on:false`를 확인하면 기존 검증을 복원할 수 있습니다. [Collab 통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/collab/test/integration/area-doc-303.test.ts:89)
- **[TP6303-RR1-07] 중간 · `p6-202-area-life.test.ts:891`.** TP6303-04 구현 지문에는 대상 시스템이 포함됩니다. 새 시험은 대상·이름·If-Match를 모두 검증한다고 적었지만 이름과 If-Match만 바꿉니다. 같은 키에서 대상만 바꾼 요청의 409 단언을 추가해야 합니다. [요청 지문 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/test/integration/p6-202-area-life.test.ts:891)

TP6303-01의 사용자 편집 보존, 04의 요청 지문 비교, 06의 `lib` 표시 제거는 코드에서 확인했습니다. 07의 단독 `revoked`·`forbidden` 응답은 401·403으로 보존되며, 앞선 커밋이 있는 경우는 RR1-01에 해당합니다. 03의 같은 키 직렬화는 구현됐고 연결 풀 회귀가 남았습니다.

나머지 기존 시험 변경은 검증을 유지합니다. 세션 회수 지점 `3→5`는 추가된 tx2 재검사 두 번을 반영해 같은 후처리 지점을 겨냥합니다. 참조 비교는 키 순서와 무관하게 `area`, `id`, `ver`와 키 개수를 확인합니다. `model-imports`의 가짜 포트에 `hold`와 `revert`를 추가한 뒤에도 취소 409, 복제 201, 잠금 순서 단언이 유지됩니다.

- 조정자 판정: 01 · 04 · 06 · 07 해결(07 단독 응답), 03은 직렬화 됐으나 연결 풀 회귀. 막는 실패 높음 5 — RR1-01 · 02(TP6303-02 잔존) · 04(05 부분) · 05(08 부분) · 03(수정 1 회귀) → 수정 2(opus-5-5 medium). RR1-06(단언 약화 — 지시 위반이라 수정 2에 포함) · RR1-07 → F-1816.

## 재리뷰 2 (gpt-6.2-sol · medium, d44bf92f..66ef7409)

치명 0 · 높음 3 · 중간 1 · 낮음 0

T-P6-303 재리뷰 2 · `d44bf92f..66ef7409`

**[TP6303-RR2-01] 높음 · [area-life.service.ts:499](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:499)**

- 문제 — 선행 커밋 뒤 재요청이 401·403을 받고, `area_revert`가 후속 편집 때문에 `changed_after`로 거절되면 API는 보상 감사와 오류 응답을 남기지만 작업본 막기를 해제하지 않습니다. 복구나 재시도가 갱신한 막기가 최대 15분간 남아 편집을 차단합니다.
- 근거 · 고칠 방향 — D-186 §5와 수정 지시서 §1. 결과가 확정된 되돌림 경로에서 같은 키의 `hold(false)`를 호출하고, `changed_after`에서도 401·403과 막기 해제를 함께 검증해야 합니다.

**[TP6303-RR2-02] 높음 · [area-doc-lock.ts:20](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-doc-lock.ts:20)**

- 문제 — 전용 풀로 분리하면서 기존 `dbPoolOptions`의 질의 시간 제한과 TCP keepalive 지연 설정이 빠졌습니다. 응답이 멎은 질의나 다른 API 인스턴스가 쥔 키를 기다리는 요청이 네 연결을 점유하면, 무관한 키와 `wait=false` 복구까지 풀 획득에서 기한 없이 대기할 수 있습니다.
- 근거 · 고칠 방향 — 수정 지시서 §3과 기존 DB 풀 설정. 공통 연결 설정을 적용하고 풀 획득·잠금 대기에 상한을 둬야 합니다. 현재 통합 시험은 서로 다른 키 12개의 정상 완료를 확인하므로, 동일 키 대기자가 풀을 채운 경우에도 다른 키와 복구가 진행하거나 제한 시간 내 반환하는지 확인해야 합니다. [DB 풀 설정](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/src/index.ts:174)

**[TP6303-RR2-03] 높음 · [area-life.service.ts:430](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:430)**

- 문제 — 복구가 대기 목록을 읽은 뒤 다른 실행이 같은 키의 tx2를 완료해도, 복구는 키 잠금 아래에서 `done`을 확인한 다음 `job.off`를 다시 실행합니다. 그 사이 관리자가 원본을 복구했다면, 오래된 대기 항목이 원본을 다시 사용 중지하고 rev와 감사를 추가합니다.
- 근거 · 고칠 방향 — 수정 지시서 §5와 1차 지적 RR1-03의 최종 상태 재확인 규칙. 원본 중지는 `done`을 기록하는 tx2에서 한 번만 실행하고, 완료 분기에서는 단건 복제의 멱등 응답 기록만 허용해야 합니다. [완료 분기](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/area-life/area-life.service.ts:468)

**[TP6303-RR2-04] 중간 · 후속 · [area-doc-303.test.ts:87](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/collab/test/integration/area-doc-303.test.ts:87)**

- 문제 — `area_revert` 전에 `moving on:false`를 확인하도록 순서는 복원됐습니다. 단언이 `on` 값만 비교해 해제 이벤트가 원래 막기와 같은 `moveKey`인지 확인하지 않습니다.
- 근거 · 고칠 방향 — 수정 지시서 §6. 같은 `moveKey`의 `on:true`와 `on:false`를 `area_revert` 호출 전에 단언해야 합니다.

RR1-02의 되돌림 표시 우선 처리와 RR1-04의 같은 키 재시도 전 막기 갱신은 코드와 단언에서 확인했습니다. RR1-01·03·05는 기본 수정이 반영됐으며 위 회귀가 남아 있습니다. RR1-06은 검증 시점이 복원됐고 키 단언이 남아 있습니다.

`git diff --check d44bf92f 66ef7409`는 통과했습니다. 이번 리뷰에서 테스트를 재실행하지 않았습니다. 작업자 보고상 전체 통합 테스트와 잠금 파일의 개별 커버리지 측정은 미실행입니다.

- 조정자 판정: RR1-02 · 04 해결, 01 · 03 · 05는 기본 수정 반영. 막는 실패 높음 3 — 모두 이번 수정이 만든 회귀(RR2-01 되돌림 거절 경로의 막기 해제 누락 · RR2-02 잠금 전용 풀의 시간 제한 · keepalive 누락 · RR2-03 완료 분기에서 job.off 재실행) → 수정 3(Codex gpt-6.3-astra · high, D-153). RR2-04(moveKey 단언) → F-1817.

## 수정 3 뒤 원인 점검(조정자)

- 수정 3(gpt-6.3-astra high, e3d1a929): RR2-01 ~ 03 반영, p6-202 통합 RED 48/6 → GREEN 54/0, area-doc-lock 커버리지 92.85%.
- 원인: 사양 · 계약 충돌은 아니다. D-186의 두 저장소(api DB · collab 문서) 사이 보상 흐름이 응답 유실 · 동시 복구 · 막기 만료 · 재시도를 모두 다뤄야 해서, 고칠 때마다 상태 분기가 늘고 그 분기에서 새 누락이 나온다(수정 1 → RR1-03, 수정 2 → RR2-01 ~ 03). 크기 · 환경 문제 아님.
- 처리: 중단하지 않고 계속. 재리뷰 3부터 gpt-6.3-astra(D-166). 재리뷰 범위는 RR2-01 ~ 03과 이번 수정이 만든 회귀(치명 · 높음)만 — 새 경로 탐색은 followups. 수정 5 뒤에도 남으면 조정자 결정(범위 축소 후보: COLLAB_RPC 비움으로 D-185 503 경로 — D-186 되돌리기).

## 재리뷰 3 (gpt-6.3-astra · high, 66ef7409..e3d1a929)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

T-P6-303 재리뷰 3 · `66ef7409..e3d1a929`

- **TP6303-RR2-01 해결** — 확정된 모든 되돌림 결과에서 같은 키의 `hold(false)`를 호출합니다. `changed_after` 거절 시 401·403 유지와 막기 해제 단언을 확인했습니다.
- **TP6303-RR2-02 해결** — 전용 풀에 `dbPoolOptions`를 적용하고 풀 획득 2초·잠금 대기 3초 상한과 503 `area_doc_pending` 처리를 구현했습니다. 같은 키 대기자가 풀을 채우는 통합 시험도 확인했습니다.
- **TP6303-RR2-03 해결** — 원본 중지는 `done`을 기록하는 tx2에서만 실행합니다. 완료 분기는 단건 복제의 멱등 응답만 기록하며, 늦은 복구에서 원본 상태·rev·감사가 유지되는지 검증합니다.

이번 변경에서 새로운 회귀는 발견하지 못했습니다.

`git diff --check` 통과. 읽기 전용 정적 리뷰로 시험은 재실행하지 않았습니다. 작업자 보고상 관련 통합 시험 54건 통과, 전체 통합 시험은 메모리 제약으로 미실행입니다.

- 조정자 판정: 통과(RR2-01 ~ 03 해결, 새 회귀 없음). 통합 전체 실행 뒤 병합.
