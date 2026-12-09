치명 0 · 높음 3 · 중간 2 · 낮음 0

**TPG6F10-01 · 높음 · 권한 없는 모델러에게 결재 문서 번호 노출**  
`openModelDocId`는 영역·버전·결재 단계만 확인합니다. 같은 ERP 영역의 다른 모델러는 설계 §13.2에 따라 진행 중인 문서를 열람할 수 없지만, 중복 신청 응답의 `detail.docId`와 메시지에서 번호를 받습니다. 기존 `canUserSeeDoc` 판정을 적용하고, 열람 권한이 없으면 번호 없이 중복을 안내하도록 수정해야 합니다. 통합 시험에도 다른 모델러의 비공개 응답을 추가해야 합니다. [model-versions.service.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/api/src/model-versions/model-versions.service.ts:60) · [model-versions.test.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/api/test/integration/model-versions.test.ts:263)

**TPG6F10-02 · 높음 · 확정 후 모델 화면에서 다음 작업을 시작할 수 없음**  
자동 생성이 제거된 상태에서 `[v<n+1> 작업 시작]`은 비활성 처리되고, 클릭해도 준비 중 안내만 표시합니다. D-070 1번이 지정한 화면 흐름이 이 커밋에서 끊깁니다. 버튼에서 명시 시작 API를 호출하고 반환된 버전을 여는 FE 변경을 함께 반영해야 합니다. [confirmRules.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/web/src/pages/model-confirm/confirmRules.ts:179) · [ConfirmButton.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/web/src/pages/model-confirm/ConfirmButton.tsx:44) · [D-070](D:/project/DBModeler/docs/impl/decisions/D-070-p2-g6b01-model-spec.md:7)

**TPG6F10-03 · 높음 · 동시 신청 시 중복 판정이 달라짐**  
두 요청이 편집 상태 사전 검사를 통과한 뒤, 첫 신청이 결재 중 상태를 커밋하고 두 번째 요청이 collab 고정에 도달하면 `not_edit`가 `CONFLICT_STATE`로 변환됩니다. 같은 버전에 진행 중 신청이 생긴 경우에도 BH-model-358의 `CONFLICT_DUPLICATE`가 반환되지 않습니다. 이 분기에서도 버전과 진행 중 문서를 다시 확인하고 동일한 열람 판정을 적용해야 합니다. [submit-flow.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/api/src/model-versions/submit-flow.ts:49) · [freeze/service.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/collab/src/freeze/service.ts:60) · [작업 지시서 §할 일 2](D:/project/DBModeler/docs/impl/specs/T-P2-G6F10.md:22)

**TPG6F10-04 · 중간 · OpenAPI 설명과 실제 응답이 어긋남**  
`x-errors`에는 `CONFLICT_DUPLICATE`가 있습니다. 제출 409 설명과 예제는 멱등 키 충돌만 설명해 `detail.reason: in_review` 응답을 문서화하지 않습니다. 다음 버전 시작 설명에도 최종 승인 시 자동 생성한다는 문구가 남아 있습니다. [제출 409 응답](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/packages/api-client/contract/fragments/model-versions.openapi.json:423) · [다음 버전 시작 설명](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/packages/api-client/contract/fragments/model-versions.openapi.json:1012)

**TPG6F10-05 · 중간 · 명시 시작 시험의 범위 거부와 동시 응답 단언이 빠짐**  
`범위 밖 403`은 `model.edit`가 없는 `tview`로 검사해 영역 범위 재검사를 검증하지 못합니다. 동시 요청의 `200` 응답도 상태만 확인하고, `created: false`는 이후 순차 요청에서만 확인합니다. 범위 밖 모델러를 사용하고 동시 요청에서 반환된 `200` 본문을 직접 단언해야 합니다. [model-versions.test.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/api/test/integration/model-versions.test.ts:349)

최종 승인 후 다음 행이 없다는 단언과 중복 오류의 코드·상세 단언을 확인했습니다. 변경된 통합 시험에 `skip` 추가는 없었습니다. 코드상 영역·버전 목록과 `work`는 확정 행을 처리하고, collab은 명시 시작 후 `base_ver`로 확정본을 읽으며, 기본 DDL은 최신 확정본을 선택합니다. 영역 잠금은 다음 버전 조회 전에 획득하며, 편집 중 버전의 낡은 `expectedRev`는 계속 `CONFLICT_STALE_REVISION`으로 처리합니다.

`fc4e742d` 정적 리뷰와 `git diff --check`를 완료했습니다. 시험은 실행하지 않았습니다. **outcome `failed`**