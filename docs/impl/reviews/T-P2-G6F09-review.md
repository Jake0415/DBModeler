치명 0 · 높음 5 · 중간 1 · 낮음 0

outcome `failed` · `49cfacc9..c10320ed`의 22개 파일을 정적 리뷰했습니다. `git diff --check`는 통과했고 시험은 실행하지 않았습니다.

**[TPG6F09-01] 높음 · [ModelObjTree.tsx:65](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/shell/ModelObjTree.tsx:65)**  
문제 — 같은 두 엔터티를 잇는 관계가 여러 개면 두 번째 관계의 삭제나 식별 전환이 첫 번째 관계에 적용될 수 있습니다. 트리가 `rid`를 보내지 않고, 실행기는 양 끝점이 일치하는 첫 관계를 고릅니다. 기존 단위시험은 `rid`를 직접 넣어 트리에서 누락되는 경우를 잡지 못합니다.  
근거 — BH-model-411 · `model.html:3330,3351–3356` · `treeCmd.ts:105`.  
제안 — 트리에서 관계 ID를 전달하고, ID가 사라졌거나 후보가 모호하면 실행을 중단하세요. 같은 끝점을 가진 두 관계로 메뉴와 Delete의 실제 대상을 단언하세요.

**[TPG6F09-02] 높음 · [ModelPage.tsx:1283](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/ModelPage.tsx:1283)**  
문제 — 예시 화면에서 본인이 낸 결재 문서의 [회수]가 활성화되어 실제 `approvalsWithdraw` 요청을 보낼 수 있습니다. 브라우저 복구 사본이 있으면 [버리기]도 그대로 실행됩니다.  
근거 — MS-model-4 · `model.html:2270,2817–2820` · `confirmRules.ts:190–196` · `WithdrawDialog.tsx:59` · `RecoverBand.tsx:192–193`.  
제안 — 예시 판정을 회수와 복구 사본 삭제 경로에도 적용하고, API 호출과 사본 삭제가 발생하지 않는지 확인하세요.

**[TPG6F09-03] 높음 · [ImportUndo.tsx:199](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/imports/ImportUndo.tsx:199)**  
문제 — 가져온 속성만 고치면 서버는 해당 엔터티를 남기지만, 창은 엔터티 ID가 `plan.edited`에 없다는 이유로 그 엔터티를 ‘가져온 그대로 · 지움’으로 표시합니다. 확인 목록과 실제 삭제 대상이 달라집니다.  
근거 — BH-model-518 · `model.html:2499–2505` · `model-imports.service.ts:479–489,609–620`.  
제안 — 서버 미리보기에서 엔터티별 삭제 여부를 받아 목록을 그리세요. 속성만 고친 엔터티의 표시와 실행 결과가 일치하는지 단언하세요.

**[TPG6F09-04] 높음 · [useModelG.tsx:281](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/views/useModelG.tsx:281)**  
문제 — 지운 항목 패널을 연 채 트리에서 속성 순서나 PK를 바꾸면 `#rp`가 그려지지 않아 명령이 조용히 끝납니다. 관계 전환도 같은 영향을 받으며, 현재 보기에 없는 관계를 편집할 때 전체 보기로 전환하는 단계도 빠졌습니다.  
근거 — BH-model-404 · BH-model-411 · `model.html:3331,3351–3356` · `ModelPage.tsx:1205,1471–1497`.  
제안 — 대상 패널을 가리는 패널을 닫고, 관계가 현재 보기에 없으면 전체 보기로 전환한 뒤 해당 객체에 명령을 실행하세요.

**[TPG6F09-05] 높음 · [BannerBox.tsx:51](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/BannerBox.tsx:51)**  
문제 — 첫 안내 띠도 `span` 안에 들어가므로 `.cv-banner.min > .banner > .grow`가 적용되지 않습니다. 여러 안내가 있을 때 접힌 첫 띠의 긴 문구가 한 줄에서 줄임표로 접히지 않습니다. 기존 시험은 실제 CSS 레이아웃을 확인하지 않습니다.  
근거 — BH-model-121 · `model.html:2636–2653` · `styles/model.css:109–111` · `model-tree-g6f09.test.ts:192–212`.  
제안 — 접힌 띠의 DOM과 CSS 선택자를 맞추고, 실제 레이아웃에서 긴 문구의 한 줄 표시와 펼침을 확인하세요.

**[TPG6F09-06] 중간 · [ModelPage.tsx:175](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f09/apps/web/src/pages/model/ModelPage.tsx:175)**  
문제 — 편집 가능한 영역이 없어 첫 조회 가능 영역으로 이동해도 ‘편집할 수 있는 첫 업무 영역을 열었습니다’라고 안내합니다. 감리 계정 시험은 입력 URL 자체가 만족하는 정규식만 확인해 이동 여부를 판별하지 못합니다.  
근거 — D-070 §3 · BH-model-001 · `model-page.test.ts:174–177`.  
제안 — 조회 전용 대체 경로에 맞는 공통 안내를 쓰고, 도착 영역 ID와 조회 전용 상태를 직접 단언하세요.