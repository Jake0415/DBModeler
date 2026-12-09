치명 1 · 높음 2 · 중간 1 · 낮음 0

T-P2-G6F12b `735dff6...37d386d` · **outcome `failed`**

**[TPG6F12B-01] 치명 · 영역 수정 응답이 모델 열람 범위를 우회함**  
문제 — `area.info`는 Admin에게 시스템 범위 예외를 허용합니다. 조회 범위가 담당 시스템으로 제한된 Admin도 영역 수정 응답에서 `model.view`로 볼 수 없는 시스템의 작업본이나 확정본 테이블 수를 받습니다. 변경 사항이 없는 수정 응답에도 같은 계산이 적용됩니다. [catalog.service.ts:391](apps/api/src/catalog/catalog.service.ts#L391) · [area-work.sql.ts:68](apps/api/src/model-versions/area-work.sql.ts#L68)  
근거 — 설계 §13.2와 `WorkAreaFields.tables`는 집계에도 호출자의 모델 열람 범위를 적용하도록 규정합니다. [설계 §13.2](docs/arch/01-backend-architecture-v1.md#L323) · [PERMS:39](packages/rules/src/perms.ts#L39) · [access.ts:46](packages/rules/src/access.ts#L46)  
제안 — 공통 응답 계산에서 `model.view`를 확인한 뒤 모델 파생 필드를 반환하고, 조회 범위가 제한된 Admin의 수정 응답을 통합 시험에 포함합니다.

**[TPG6F12B-02] 높음 · 처음 열기 전의 다음 작업 버전을 빈 영역으로 집계함**  
문제 — 체크포인트와 갱신이 없는 새 작업 버전은 `tables: 0`을 반환합니다. 실제 공동 편집 경로는 같은 버전을 기준 확정본으로 초기화하므로, 사용자가 모델을 열기만 해도 목록의 테이블 수와 작성 상태 배지가 바뀔 수 있습니다. 통합 시험은 조회 전에 v2에 본문을 직접 넣어 이 구간을 건너뜁니다. [area-work.sql.ts:38](apps/api/src/model-versions/area-work.sql.ts#L38) · [doc-ctl.ts:193](apps/collab/src/doc-ctl.ts#L193) · [model-work.test.ts:301](apps/api/test/integration/model-work.test.ts#L301)  
근거 — `WorkAreaFields.tables`와 목업 `sizeOf`는 사용자에게 표시되는 작업본의 살아 있는 엔터티를 셉니다. [계약 조각:598](packages/api-client/contract/fragments/model-work.openapi.json#L598) · [system.html:115](docs/ux/mockups/system.html#L115)  
제안 — 저장된 작업본이 아직 없으면 공동 편집과 같은 기준 확정본을 사용하고, 첫 접속 전후의 집계가 같은지 단언합니다.

**[TPG6F12B-03] 높음 · 삭제된 영역의 PUT 응답이 계약과 다름**  
문제 — 기존 `next`와 `work`는 같은 영역 조회 규칙을 사용합니다. 삭제된 영역과 없는 영역 모두 담당 범위 계정에 `403 FORBIDDEN_SCOPE`를 반환해 존재 여부를 숨깁니다. 이번 통합 시험은 이 동작을 고정하지만, 채택된 계약 조각은 두 경우 모두 `404 NOT_FOUND`를 명시합니다. [model-versions.service.ts:218](apps/api/src/model-versions/model-versions.service.ts#L218) · [model-versions.service.ts:265](apps/api/src/model-versions/model-versions.service.ts#L265) · [model-work.test.ts:213](apps/api/test/integration/model-work.test.ts#L213)  
근거 — `modelVersionsSetWork` 설명과 404 응답 정의. [계약 조각:16](packages/api-client/contract/fragments/model-work.openapi.json#L16) · [계약 조각:197](packages/api-client/contract/fragments/model-work.openapi.json#L197)  
제안 — 존재 은닉을 유지하면서 응답 규칙을 확정하고 계약, 구현, 시험을 일치시킵니다.

**[TPG6F12B-04] 중간 · 작성 상태 감사에 시스템 코드가 빠짐**  
문제 — 변경과 감사는 같은 트랜잭션에 기록되고 두 동작 모두 모델 필터로 분류됩니다. 다만 공통 감사 함수가 `sysCode: null`을 저장해 해당 시스템으로 귀속할 수 없습니다. 통합 시험은 동작명만 단언합니다. [model-versions.service.ts:105](apps/api/src/model-versions/model-versions.service.ts#L105) · [model-versions.service.ts:277](apps/api/src/model-versions/model-versions.service.ts#L277) · [model-work.test.ts:80](apps/api/test/integration/model-work.test.ts#L80)  
근거 — 설계 §13.6은 감사 행에 시스템 범위를 요구합니다. [설계 §13.6](docs/arch/01-backend-architecture-v1.md#L346)  
제안 — 영역의 시스템 코드를 기록하고 `kind`, 시스템 코드, 전후 값을 통합 시험에서 단언합니다.

목록은 페이지를 자른 뒤 문서를 묶어 읽어 영역별 추가 질의가 없습니다. 결재 정책 행이 있으면 판정 맥락 조회는 보고된 4회에서 5회로 늘어납니다. 모델 열람 범위 안에서는 제출 사본 수에 문서 열람 판정을 적용하며, 단계와 신청 시각은 계약에 따라 표시합니다. 패키지 변경 범위와 BH-system-019의 단언을 확인했습니다. `git diff --check`는 통과했습니다. 시험과 생성물 재생성은 수행하지 않았습니다.