# T-P6-405 리뷰 기록

## 리뷰 1(Sol medium, 2026-12-18) — 1ede06cc · 46430514 · 10f24780

치명 0 · 높음 2 · 중간 2 · 낮음 1

**[TP6405-01] 높음 · [apps/collab/src/freeze/service.ts:217](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/collab/src/freeze/service.ts:217)**  
만료된 고정이 남아 있는 삭제 보관 영역을 열면, 문서 적재가 고정 해제와 버전 `rev` 증가를 DB에 기록합니다. 직후 다시 읽을 때는 삭제 보관 영역을 제외하므로 문서의 메모리 고정이 남습니다. `verifyFresh`는 DB와 메모리의 고정 상태가 다른 채로 재시도하다 `4500 load-failed`로 접속을 거부합니다. 영역 삭제 판정은 고정 유무를 검사하지 않으므로 가능한 상태입니다. D-190 §2와 T-P6-405 §4에 맞춰 삭제 보관 문서의 열기와 재판정에서는 고정 만료 쓰기를 건너뛰고, 만료된 고정이 남아 있어도 조회 전용으로 열리는 시험을 추가해야 합니다.

**[TP6405-02] 높음 · [apps/collab/test/integration/collab.server.test.ts:104](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/collab/test/integration/collab.server.test.ts:104)**  
새 시험은 최초 접속의 조회 전용 상태와 Y 업데이트 거부를 단언합니다. 다만 `pg_notify` 뒤 기존 연결의 권한 재판정이 끝났는지 확인하지 않아, 알림이 아직 처리되지 않아도 두 번째 쓰기 거부 단언이 통과할 수 있습니다. 작업자가 보고한 최초 RED도 준비 SQL의 `areas_off_ck` 오류에서 멈췄습니다. 수정된 준비 조건으로 접속 단언에서 실패하는 RED를 기록하고, 기존 연결의 재판정 완료를 관찰한 뒤 쓰기 거부와 미반영을 단언해야 합니다. 근거는 T-P6-405 §4와 시험 계획 §2 G1·G2입니다.

**[TP6405-03] 중간 · [apps/collab/src/freeze/service.ts:149](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/collab/src/freeze/service.ts:149)**  
확인 요청 ⑤는 이미 열린 조회 세션을 끊는 문제입니다. 버전 상태 알림 또는 DB 리스너 재연결로 재동기화하면, 삭제 보관 영역을 제외한 조회 결과가 `null`이 되어 열린 연결을 `4404 not-found`로 닫습니다. 동기화를 마친 웹 화면은 현재 화면에서 `area-gone` 잠금을 표시하고 다시 열도록 안내합니다. 해당 조회 세션에는 승인된 편집이 없으므로 데이터 손실 경로는 확인되지 않았습니다. 재동기화에서 보관 행과 실제로 사라진 행을 구분해 보관 문서는 조회 전용으로 유지하고, batch·freeze 쓰기 게이트는 현재 범위를 유지해야 합니다. [웹 연결 종료 처리](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/model/collab/session.ts:587)

**[TP6405-04] 중간 · [docs/impl/03-test-plan.md:42](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/docs/impl/03-test-plan.md:42)**  
작업자 보고의 커버리지 측정은 API 통합 시험 한 파일에 한정됐습니다. 보고된 `catalog.service` 65%, `model-versions` 13.5%, `basis` 14.7%로는 G1의 변경 파일 줄 커버리지 80% 충족을 확인할 수 없습니다. 관련 시험을 합쳐 변경 파일별 커버리지를 제출해야 합니다.

**[TP6405-05] 낮음 · [packages/api-client/contract/fragments/catalog.openapi.json:703](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/packages/api-client/contract/fragments/catalog.openapi.json:703)**  
추가된 설명은 영구 삭제된 영역에 항상 404가 반환되는 것처럼 읽힙니다. 같은 설명 앞부분과 실제 게이트에 따르면 담당 시스템 범위 계정은 사라진 영역의 소속을 확인할 수 없어 403을 받습니다. 404에 권한 판정 조건을 명시하고, `areasList` 제외 설명의 대상도 `deleted`로 좁혀야 합니다. 현재 목록에는 `off` 영역이 포함됩니다.

**검증** · 선택 칸과 `areasGet` 설명이 계약 조각, 서버 계약, OpenAPI 및 해당 클라이언트 생성물에 일치했습니다. 코드상 삭제 보관 영역을 포함하는 API 읽기는 영역 상세와 `model.view` 버전 목록으로 제한되며, 목록 제외·PATCH 404·범위 밖 403 경로를 확인했습니다. 자동 영구 삭제와 이에 딸린 할당 해제 감사만 `system`/`시스템`으로 기록되며, 수동 삭제와 D-186 ④ 작업본 복구의 감사 실행자 처리는 유지됩니다. 단위 시험 5개 파일 110건과 `git diff --check`가 통과했습니다. 고정 단위 시험 파일은 임시 디렉터리 생성이 `EPERM`으로 차단됐고, 통합 시험과 E2E는 직접 실행하지 않았습니다. 파일은 수정하지 않았습니다.

### 판정(조정자)
- 01 · 02 높음 → 수정 1(docs/impl/specs/T-P6-405-fix1.md). 03 중간 → F-1888, 05 낮음 → F-1889. 04(커버리지)는 G1 제출 요건으로 수정 1 제출에 포함.
