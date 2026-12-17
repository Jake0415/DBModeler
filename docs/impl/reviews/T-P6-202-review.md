# T-P6-202 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, main...32ef305a)

치명 1 · 높음 5 · 중간 2 · 낮음 0

**[TP6202-01] 치명 · [area-life.reads.ts:56](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.reads.ts:56), [area-purge.ts:40](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/jobs/area-purge.ts:40)**  
다른 영역의 현재 `review`·`confirmed` 버전에 참조가 스냅샷으로만 남아 있으면 `refBy`에서 빠진다. API의 대체 경로는 `edit` 버전만 읽고, worker는 현재 버전의 `snapshot_id` 대신 이전 확정본을 찾는다. F-916과 X-05에서 보존하도록 한 참조 대상이 수동 삭제, 시스템 홈 자동 삭제, worker에서 영구 삭제될 수 있다. 버전 상태에 맞춰 현재 스냅샷이나 작업본을 읽고, 참조가 스냅샷에만 있는 경우 세 경로 모두 영역을 보존하고 삭제 감사를 남기지 않는지 검증해야 한다.

**[TP6202-02] 높음 · [area-life.service.ts:163](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.service.ts:163)**  
정리 요청이 영역 행을 잠가도 확정 신청은 버전 행을 잠그는 별도 경로에서 진행된다. 확정 신청이 커밋하기 전에 정리가 이력을 읽으면, 같은 영역에 삭제 보관과 결재 중 상태가 모두 커밋될 수 있다. X-04와 `areaLifeGate`의 결재 중 정리 금지를 지키려면 두 경로가 공통 잠금 순서로 직렬화되도록 하고, 잠금을 얻은 뒤 영역 상태와 결재 이력을 다시 확인해야 한다.

**[TP6202-03] 높음 · [area-life.service.ts:516](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.service.ts:516)**  
전체 옮기기는 계획을 다시 계산한 뒤 각 영역을 ID로 잠그지만, 잠근 영역이 여전히 계획의 원래 시스템에 속하는지 확인하지 않는다. 그 사이 다른 관리자가 영역을 제3의 시스템으로 옮기면, 이전 계획이 새 시스템에서 영역을 옮기고 그곳의 `user_areas` 할당까지 지울 수 있다. 복제와 옮기기 모두 잠금 후 원래 시스템과 계획 당시 `rev`를 대조하고, 바뀐 행은 재계획 대상으로 돌려야 한다.

**[TP6202-04] 높음 · [area-life.service.ts:574](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.service.ts:574), [area-life.service.ts:585](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.service.ts:585)**  
전체 옮기기의 개별 영역 트랜잭션에서만 실행자를 재검사한다. 앞선 영역이 커밋된 직후 Admin 권한이 회수돼도 후처리가 참조를 다시 잇거나 `user_systems`에 담당자를 추가할 수 있다. T-P6-202의 실행 직전 권한 재검사를 후처리에도 적용하고, 권한 회수 후 새 변경과 감사가 생기지 않는지 검증해야 한다.

**[TP6202-05] 높음 · [area-life.service.ts:478](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.service.ts:478)**  
전체 옮기기는 같은 회차의 영역을 참조한다는 이유만으로 작업본 포트가 필요하다고 판정한다. 두 영역이 타입 변환 없이 그대로 옮겨지면 ID가 유지되고, 후처리도 같은 ID라 다시 잇지 않는다. 이 경우에도 현재 구현은 `503 area_doc_pending`을 반환한다. D-185에 맞춰 실제 변환이나 참조 대상 ID 변경이 필요한 경우에만 포트를 요구하고, 포트 없이 두 영역이 함께 이동하는 사례를 검증해야 한다.

**[TP6202-06] 높음 · [area-life.service.ts:441](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.service.ts:441)**  
정상 재시도는 공용 멱등 인터셉터가 처리한다. 복제 트랜잭션이 커밋된 뒤 인터셉터가 성공 응답을 저장하기 전에 중단되면, 같은 키를 다시 처리할 때 최초 `201`과 `cloneId`를 재생할 수 없다. 이름이 그대로면 `409 name_taken_clone`으로 끝난다. `areasClone`의 한 번만 생성한다는 계약에 맞춰 기존 `completeIdempotencyInTx`를 사용해 복제 행·감사·성공 응답을 함께 커밋하고, 동일 키 재생과 커밋 직후 중단을 검증해야 한다.

**[TP6202-07] 중간 · [area-life.controller.ts:171](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.controller.ts:171), [area-life.service.ts:607](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.service.ts:607)**  
담당 밖 모델러에게 계약의 `detail.reason=not_scope`가 빠지고, Admin 단독 계정은 `model.edit` 가드에 걸려 `admin_direct` 판정까지 도달하지 않는다. TP6101-04의 역할별 사유가 반환되도록 이 operation의 진입 판정과 범위 거절을 조정하고, 통합 시험에서 상태 코드와 사유를 함께 단언해야 한다.

**[TP6202-08] 중간 · [area-life.controller.ts:114](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.controller.ts:114)**  
옮기기·복제·전체 실행이 D-185에 따라 실제로 `503 SERVER_UNAVAILABLE`을 반환하지만, 생성된 OpenAPI의 세 operation에 이 오류 응답이 없다. 계약 조각과 API 오류 메타데이터에 `503`을 반영하고 계약 대조 시험에서 확인해야 한다.

`main...32ef305a`의 25개 파일을 읽기 전용으로 검토했고 `git diff --check`를 통과했다. 시험은 직접 재실행하지 않았다. 작업자 보고의 RED → GREEN 증거는 계획 단위 시험과 F-1599·F-385에 한정된다. 전체 통합 시험은 메모리 제한으로 중단됐고, 작업자 보고상 포트 파일 커버리지도 75%로 파일별 80% 기준에 미달한다.

- 조정자 판정: 치명 1(TP6202-01 스냅샷 참조 누락 → 영구 삭제) · 높음 5(02 ~ 06) → 수정 1(opus-5-5 medium, task_0090e5542bc4). 중간 2 → F-1806 · F-1807.
