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

## 재리뷰 1 (gpt-6.2-sol · medium, 32ef305a..9c0edd44)

치명 0 · 높음 2 · 중간 1 · 낮음 0

**[TP6202-RR1-01] 높음 · 영역 정리와 엑셀 가져오기 취소가 교착할 수 있습니다.** 이번 수정에서 영역 정리는 영역 행을 잠근 뒤 버전 행을 기다립니다. 같은 영역의 가져오기 취소는 버전 행을 먼저 잠근 뒤 영역 행을 기다립니다. 두 요청이 각각 첫 잠금을 잡으면 PostgreSQL이 한쪽을 `40P01`로 중단합니다. TP6202-02 수정 지시와 T-P3-016 수정 지시에 따라 두 경로의 잠금 순서를 통일하고, 두 트랜잭션이 겹칠 때 한쪽이 대기 후 정상 종료하는지 통합 시험으로 확인해야 합니다. [area-life.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.service.ts:167) · [model-imports.service.ts 버전 잠금](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/model-imports/model-imports.service.ts:580) · [model-imports.service.ts 영역 잠금](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/model-imports/model-imports.service.ts:611)

**[TP6202-RR1-02] 높음 · 확정 신청의 영역 상태 검사가 세션·권한 재검사를 앞질러 응답과 감사가 달라집니다.** 사전 검사를 통과한 뒤 영역 사용 중지와 세션 회수가 모두 커밋되면, `commitSubmit`은 기존 `401 SESSION_REVOKED` 대신 `409 CONFLICT_STATE`와 `area_off`를 반환합니다. 실패 감사에도 `CONFLICT_STATE`가 남습니다. 기존 세션·권한 재검사를 먼저 수행하고, 버전 잠금을 유지한 채 영역 상태를 검사해야 합니다. 새 시험은 요청 전에 영역을 중지하므로 이 경합에서의 응답과 감사를 검증하지 못합니다. [model-versions.service.ts 상태 검사](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/model-versions/model-versions.service.ts:478) · [model-versions.service.ts 실패 감사](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/model-versions/model-versions.service.ts:448) · [model-versions.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/test/integration/model-versions.test.ts:618)

**[TP6202-RR1-03] 중간 · 후속 · 미리보기 이후 바뀐 영역 리비전이 계획 검증을 통과할 수 있습니다.** 잠금 후 비교하는 `rev`는 실행 요청에서 다시 계산한 값입니다. 미리보기와 실행 요청 사이에 설명만 바뀌면 계획 행과 `planHash`가 그대로여서, 달라진 영역이 실행됩니다. 미리보기에서 확인한 원본 시스템과 영역 리비전을 계획 검증에 포함해야 합니다. [area-life.service.ts 계획 생성](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.service.ts:503) · [area-life.service.ts 실행 검증](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.service.ts:526)

TP6202-01은 수동 삭제·시스템 홈 자동 삭제·worker 경로에서 현재 결재 중·확정 사본의 참조를 읽는 것을 확인했습니다. TP6202-03은 실행 계획을 다시 계산한 뒤 바뀐 영역을 건너뜁니다. TP6202-04~06은 후처리 실행자 재검사, 포트 없이 참조 ID를 유지하는 일괄 이동, 복제와 멱등 응답의 동시 커밋을 확인했습니다.

`32ef305a..9c0edd44`의 10개 파일을 읽기 전용으로 검토했습니다. `git diff --check`는 통과했고, 통합 시험은 재실행하지 않았습니다. 작업자 보고의 전체 통합 시험은 메모리 부족으로 중단됐습니다.

- 조정자 판정: 01 ~ 06 해결. 새 높음 2(RR1-01 정리 ↔ 가져오기 취소 잠금 순서 교착 · RR1-02 commitSubmit 영역 검사가 세션 재검사를 앞지름)는 수정 1이 만든 회귀 → 수정 2(opus-5-5 medium, task_8e1e414094b4, main 병합 포함). 중간 1 → F-1810.

## 재리뷰 2 (gpt-6.2-sol · medium, dbd115a3..3fa8557c)

치명 0 · 높음 1 · 중간 1 · 낮음 0

**[TP6202-RR2-01] 높음 · [model-imports.service.ts:580](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/model-imports/model-imports.service.ts:580)**  
가져오기 취소가 확정본의 `409 CONFLICT_STATE`를 반환하기 전에 영역 잠금을 기다리면서 복제와 교착할 수 있습니다. 시스템 A에서 가져온 영역을 B로 옮겨 확정한 뒤, 그 영역을 A로 복제하는 경우입니다. 복제가 영역 행을 잠근 직후 취소가 가져오기 묶음의 시스템 A를 잠그면, 취소는 영역 행을 기다리고 복제는 시스템 A를 기다립니다. 변경 전에는 이 순서에서 취소가 확정본을 확인하고 `409`로 끝났습니다. 수정 지시서 RR1-01에 맞춰 복제와 취소의 시스템·영역 잠금 순서를 통일하고, 이 동시 실행에서 취소가 `409`를 반환하고 복제가 완료되는지 검증해야 합니다. [복제의 대상 시스템 잠금](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/area-life/area-life.service.ts:416)

**[TP6202-RR2-02] 중간 · 후속 · [area-purge.ts:115](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/jobs/area-purge.ts:115)**  
영구 삭제와 취소 사이에는 기존 교착 경로가 남아 있습니다. 취소가 가져오기 묶음 행을 잠그고 영역 행을 기다리는 동안, 워커가 영역 삭제를 진행하면 `ON DELETE SET NULL`이 같은 묶음 행의 잠금을 기다립니다. 시스템 홈의 자동 영구 삭제도 같은 외래 키를 거칩니다. 영구 삭제와 취소에서 영역·묶음 잠금 순서를 통일하고 동시 실행을 검증해야 합니다. [취소의 묶음 잠금](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/model-imports/model-imports.service.ts:211) · [외래 키 정의](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/packages/db/migrations/0008_intake.sql:70)

- **RR1-01 부분 해결.** 같은 영역 정리와 취소는 영역 → 버전 순서로 잠급니다. 취소의 정상 응답, 감사 기록, 재시도 응답을 만드는 코드는 유지됐습니다. 위 복제 경로에서 기존 거절 응답과 대기 동작이 달라졌습니다.
- **RR1-02 해결.** `commitSubmit`은 버전 잠금을 유지한 채 세션·권한을 재검사한 뒤 영역 상태를 읽습니다. 추가 테스트는 세션 회수와 영역 중지가 겹칠 때 `401 SESSION_REVOKED`, 영역만 중지됐을 때 `409 CONFLICT_STATE`의 `area_off`, 그리고 각각의 실패 감사를 검증합니다.

`dbd115a3` → `3fa8557c`를 읽기 전용으로 검토했고 `git diff --check`는 통과했습니다. 통합 테스트는 재실행하지 않았습니다. 작업자 보고에는 대상 통합 테스트 130건 통과가 기록돼 있습니다.

- 조정자 판정: RR1-02 해결. RR1-01 부분 해결 — 새 높음 RR2-01(복제 ↔ 가져오기 취소 시스템 · 영역 잠금 순서 교착, 이번 수정이 만든 회귀 → 속도 규칙 1로 막는 실패) → 수정 3(Codex Astra 6.3 · high). RR2-02 중간(기존 경로 — 영구 삭제 ↔ 취소) → F-1811.

## 재리뷰 3 (gpt-6.3-astra · high, 3fa8557c..e7e9694c)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- **TP6202-RR2-01 해결** — 단건·일괄 복제와 이동의 잠금 순서가 대상 시스템 → 영역 → 버전으로 통일됐다. 확정본 취소는 영역 잠금 전에 `409 CONFLICT_STATE`를 반환한다. 추가 통합 시험에서 복제 `201`, 취소 `409 confirmed`, 영역 잠금 중 조기 거절을 검증한다.
- **TP6202-RR1-01 해결 유지** — 영역 정리와 가져오기 취소가 모두 영역 → 버전 순서로 잠근다.
- **TP6202-RR1-02 해결 유지** — `commitSubmit`의 세션·권한 재검사 우선순위, `401 SESSION_REVOKED`와 `409 area_off` 응답 및 실패 감사가 유지된다.

이동·일괄 복제·`commitSubmit`에서 이번 수정으로 발생한 새로운 교착이나 응답 회귀는 발견되지 않았다.

`3fa8557c..e7e9694c`의 변경 파일 4개를 읽기 전용으로 검토했다. `git diff --check`는 통과했다. 시험은 직접 재실행하지 않았으며, 작업자 보고상 대상 통합 시험 147건과 단위 시험 1,630건이 통과했다. 전체 통합 시험은 메모리 제한으로 미실행이다. F-1810·F-1811은 지시대로 제외했다.

- 조정자 판정: 통과 — RR2-01 해결, RR1-01 · 02 유지. 수정 3 뒤 원인 점검: 사양 · 계약 문제 아님(영역 수명 13 operation이 시스템 · 영역 · 버전 · 묶음 행을 서로 다른 순서로 잠가 수정마다 다른 경로에서 교착 — 수정 3에서 시스템 → 영역 → 버전 전역 순서로 정리, 남은 묶음 행 경로는 F-1811). 전체 통합 시험은 메모리로 미실행 → G6에서 확인. 병합.
