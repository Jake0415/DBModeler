치명 0 · 높음 0 · 중간 2 · 낮음 0

**outcome `succeeded`** · `3e1a1da8` 재리뷰에서 막는 실패는 없었습니다. 아래 2건은 참고입니다.

- **TPG6F09-R1-01 고쳐짐** — 트리가 관계 ID를 보내고, 같은 작업본에서는 ID가 사라지면 중단합니다. ID 없는 명령이나 다른 화면에서 이어받은 명령은 끝점 후보가 하나일 때만 실행합니다. [ModelObjTree.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/shell/ModelObjTree.tsx:66) · [treeCmd.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/treeCmd.ts:106)
- **TPG6F09-R1-02 고쳐짐** — 예시 화면의 [회수]는 목업의 비활성 패턴대로 흐리게 표시되고, 누르면 이유를 안내합니다. 복구 띠는 예시 화면 진입 시 보관본 조회와 자동 정리를 건너뜁니다. [confirmRules.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model-confirm/confirmRules.ts:225) · [RecoverBand.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/recover/RecoverBand.tsx:93)
- **TPG6F09-R1-03 고쳐짐** — 속성만 고친 엔터티를 삭제 목록에서 뺍니다. `entityId`가 없는 옛 응답은 속성 ID로 소유 엔터티를 찾습니다. 배치 밖 속성이 붙은 엔터티도 남기는 서버 규칙을 반영합니다. [ImportUndo.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/imports/ImportUndo.tsx:100) · [model-imports.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/api/src/model-imports/model-imports.service.ts:614)
- **TPG6F09-R1-04 고쳐짐** — 지운 항목·체크포인트 패널을 닫고, 관계의 양 끝 중 하나가 현재 보기에 없으면 전체 보기로 전환합니다. [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/ModelPage.tsx:1209) · [useModelG.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/views/useModelG.tsx:294)
- **TPG6F09-R1-05 고쳐짐** — 안내 띠가 컨테이너의 직계 자식이라 한 줄 줄임표 선택자가 적용됩니다. `.fold` 상태가 같으면 클래스 변경이 멈추고, 효과를 정리할 때 두 옵저버를 해제합니다. [BannerBox.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/BannerBox.tsx:37)
- **TPG6F09-R1-06 고쳐짐** — 편집 가능한 영역이 없어 첫 조회 가능 영역으로 이동하면 조회 전용 문구를 표시합니다. [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/ModelPage.tsx:163)

**참고**

- **TPG6F09-R1-07 중간 · 기존 동작** — 모델 검증 패널이 열린 상태에서는 트리 속성 명령이 `#rp`를 열어도 검증 패널이 렌더링 우선순위를 가져 속성 행에 키를 전달하지 못합니다. 목업은 `showRP()` 호출 시 다른 우측 패널을 닫습니다. [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/ModelPage.tsx:1475) · [useModelG.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/views/useModelG.tsx:281) · [model.html](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/docs/ux/mockups/model.html:774)
- **TPG6F09-R1-08 중간 · 시험 누락** — 회수 회귀 시험은 버튼의 상태만 검사합니다. 수정 지시서가 요구한 클릭 후 회수 창 미표시와 `approvalsWithdraw` 미호출은 검증하지 않습니다. [model-confirm-units.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/test/model-confirm-units.test.ts:107)

`git show --check`는 통과했습니다. 정적 재리뷰만 수행했으며 시험은 실행하지 않았습니다.