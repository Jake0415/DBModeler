치명 0 · 높음 1 · 중간 1 · 낮음 1

**T-P2-G6F10 재리뷰 2 · `a605ab70` · outcome `failed`**

- **R1-01 고쳐짐.** 확정·결재 중 잠금에서도 다음 버전을 시작할 수 있습니다. `model.edit`와 담당 범위, 예시 화면 제한이 유지되며, 이미 다음 버전이 있으면 작업본 열기로 분기합니다. 권한 회수 잠금에서 새 회귀가 생겼습니다. [confirmRules.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/web/src/pages/model-confirm/confirmRules.ts:196)
- **R1-02 고쳐짐.** 201·200과 이동 대상인 `stale` 응답은 영역 재조회를 기다린 뒤 이동합니다. 정상 재조회로 갱신된 `area.version.ver`를 모델 화면이 세션 이름에 사용합니다. `areaKey`를 내보낸 뒤에도 `useArea`의 키 값과 조회 조건은 같습니다. [ConfirmButton.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/web/src/pages/model-confirm/ConfirmButton.tsx:68) · [AreaHead.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/web/src/pages/ddl/AreaHead.tsx:18) · [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/web/src/pages/model/ModelPage.tsx:179)
- **R1-03 고쳐짐.** 409 `stale`에 `ver`가 있으면 목업 문구를 표시하고 최신 작업본으로 이동합니다. `ver`가 없으면 기존 상태 변경 안내를 표시하고 현재 주소에 머뭅니다. [confirmRules.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/web/src/pages/model-confirm/confirmRules.ts:412)
- **R1-05 고쳐짐.** 조회 파일명과 다운로드 헤더 모두 `basis.schemaName`을 사용합니다. 사본의 `schema_name`이 `null`이면 현재 시스템 스키마를 사용합니다. [basis.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/api/src/outputs/basis.ts:155) · [조회 파일명](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/api/src/outputs/outputs.service.ts:258) · [다운로드 파일명](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/api/src/outputs/outputs.service.ts:307)

**[TPG6F10-R2-01] 높음(회귀) · 권한 회수 잠금에서 작업 시작 버튼 활성화**

- **문제** — `nextBtn`이 모든 잠금을 무시합니다. `revoked`가 도착한 뒤에도 화면의 계정 정보에 기존 `model.edit`가 남아 있으면 버튼이 활성화되고 POST를 보냅니다. `stale-tab` 입력도 같은 판정을 타며, 현재 공동 편집 경로에서는 이 잠금이 발생하지 않는다고 명시돼 있습니다. API의 권한 재검사는 유지됩니다. [버튼 판정](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/web/src/pages/model-confirm/confirmRules.ts:200) · [권한 회수 처리](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/web/src/pages/model/collab/session.ts:567) · [잠금 유형](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/web/src/pages/model/collabPort.ts:32) · [API 재검사](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/api/src/model-versions/model-versions.service.ts:243)
- **근거·제안** — 목업은 클릭 시 권한 변경을 감지하면 작업 시작 전에 중단합니다. 원본 잠금 사유를 판정에 전달해 `review`·`confirmed`만 예외로 두고, `revoked` 상태에서는 POST가 발생하지 않는지 검증해야 합니다. [모델 목업](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/docs/ux/mockups/model.html:2861)

**참고 2건**

- **[TPG6F10-R2-02] 중간.** 영역 재조회 오류는 `invalidateQueries`가 기본 동작으로 흡수하므로 이동 호출은 이어집니다. 영역 오류가 남으면 모델 화면은 오류를 표시합니다. 시험은 조회 결과로 계산한 세션 이름을 직접 비교하며, 실제 `port.open` 호출과 재조회 실패는 검증하지 않습니다. [재조회와 이동](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/web/src/pages/model-confirm/ConfirmButton.tsx:71) · [모델 오류 처리](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/web/src/pages/model/ModelPage.tsx:88) · [세션 이름 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/web/test/model-confirm-next.test.ts:53)
- **[TPG6F10-R2-03] 낮음.** `OLD_SCH_`를 검증하는 통합 시험은 조회 응답을 확인합니다. 다운로드의 `Content-Disposition`에도 사본 스키마가 들어가는지 확인하는 단언은 없습니다. [DDL 통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f10/apps/api/test/integration/outputs.test.ts:243)

`git diff --check a605ab70^ a605ab70`은 종료 코드 0이었습니다. 테스트는 실행하지 않았습니다.