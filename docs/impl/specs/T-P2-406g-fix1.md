역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 작업 지시서 docs/impl/specs/T-P2-406g.md, 리뷰 지시서 docs/impl/specs/T-P2-406g-review.md
작업: T-P2-406g 수정 1 — worktree t-p2-406g(브랜치 Jake0415/t-p2-406g, 마지막 24d8180)에서 이어서. 아래 리뷰(sol medium, 범위 16dad0f...24d8180)의 **치명 · 높음 전부**를 고친다.
모델 · effort: claude-opus-5-5 · medium
## 조정자 판정
- 막는 실패: 치명 · 높음 전부(아래 원문). 각 지적마다 실패하는 시험 먼저(RED) → 고침(GREEN).
- 고치지 않음: 중간 TP2406g-06 · 07 → followups F-503 · F-504(이번 회차에서 손대지 않는다 — 고친 곳과 겹쳐 자연히 고쳐지면 보고에만 적는다).
- 지적이 사양(목업 · 지시서 · 계약)과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다(조정자 판정).
- 범위 밖 파일(공용 패키지 등)이 필요하면 고치지 말고 orca orchestration ask로 묻는다.
## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck(F-397 환경 오류는 이전처럼 구분해 적음) · npm run lint · 바뀐 경로의 VITEST_MAX_FORKS=2 npx vitest run <경로>
- trace:test · test:record 금지. 커밋 메시지에 ‘수정 1 · opus medium · 리뷰 지적 ID’.
보고: 지적 ID마다 고침/반론 · 바꾼 파일 · 명령별 통과/실패/건너뜀 · RED→GREEN 증거.

## 리뷰 원문
치명 0 · 높음 5 · 중간 2 · 낮음 0  
T-P2-406g 리뷰 결과 `failed` (`16dad0f...24d8180`)

[TP2406g-01] 높음 · [ModelPage.tsx:362](<C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406g/apps/web/src/pages/model/ModelPage.tsx:362>)  
문제: 사용자 보기에서 자동 배치하면 영역의 모든 엔터티 좌표를 현재 보기의 `pos`에 기록합니다. `pos` 키가 보기 소속을 결정하므로 숨겨 둔 엔터티가 모두 나타납니다. 트리에서 보기 밖 엔터티를 선택한 뒤 캔버스에서 Shift+방향키를 눌러도 그 엔터티가 보기에 들어갑니다.  
근거: T-P2-406g 할 일 4·5, DG-R01, BH-model-115·393.  
제안: 자동 배치와 키보드 이동을 현재 보기에 배치된 엔터티로 제한하고, 좌표 변경 전후에 보기 소속이 유지되는지 확인합니다.

[TP2406g-02] 높음 · [treeCmd.ts:77](<C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406g/apps/web/src/pages/model/treeCmd.ts:77>)  
문제: 트리의 속성 명령은 행의 속성 ID를 버리고 논리명과 물리명으로 첫 일치 항목을 고릅니다. 같은 이름과 물리명을 가진 두 번째 속성에서 삭제하면 첫 번째 속성이 지워집니다.  
근거: T-P2-406g 할 일 6, BH-model-403·416, 목업 `model.html:3324`.  
제안: 같은 작업본에서는 트리 행의 속성 ID로 대상을 다시 찾고, 다른 작업본에서 이름으로 찾아야 할 때는 후보가 하나일 때만 실행합니다.

[TP2406g-03] 높음 · [ModelTree.tsx:84](<C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406g/apps/web/src/shell/ModelTree.tsx:84>)  
문제: 모델 편집기만 객체 트리 자료를 게시하고 화면을 떠날 때 자료를 지웁니다. 다른 화면에는 명령을 고를 객체 행이 없습니다. 저장된 명령이 있어도 개발 진입점의 `StrictMode`에서 첫 effect가 명령을 소비하고 정리가 실행 타이머를 취소합니다. 기존 시험은 저장소에 명령을 직접 넣어 화면 간 전달 경로를 건너뜁니다.  
근거: T-P2-406g 할 일 6, BH-model-417, 목업 `assets/app.js:3376`.  
제안: 다른 화면에서도 객체 행에서 명령을 시작할 수 있게 하고, 실행 시점에 명령을 한 번 소비하도록 맞춥니다. 출발 화면에서 명령을 골라 도착 후 한 번 실행되는 흐름을 검증합니다.

[TP2406g-04] 높음 · [useModelG.tsx:207](<C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406g/apps/web/src/pages/model/views/useModelG.tsx:207>)  
문제: 사전 끌어 놓기와 Enter가 폐기 용어에도 약어·도메인을 적용합니다. 도메인 조회가 실패하면 타입이 비어 있는 속성을 추가하고 성공 토스트를 띄웁니다.  
근거: MD-50, T-P2-406g 할 일 3, 기존 406 용어 적용 규칙 `ModelPage.tsx:592`·`:623`·`:628`.  
제안: 두 입력 경로에 406의 활성 용어 검사와 도메인 조회 실패 처리를 적용합니다.

[TP2406g-05] 높음 · [ModelPage.tsx:813](<C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406g/apps/web/src/pages/model/ModelPage.tsx:813>)  
문제: 표 모드 CSS가 `#vw`를 감싼 툴바 직계 `span`을 숨겨 [다이어그램]·[표] 전환 버튼이 사라집니다. 열기 전 초점이 돌아갈 기본 대상도 숨겨집니다. 동시에 가려진 캔버스와 노드는 탭 순서에 남습니다.  
근거: PN-31G, BH-model-369·370, 목업 `model.html:1585`·`:1589`, `model.css:165`.  
제안: 표 모드에서 전환 버튼을 유지하고 캔버스 본체를 비활성화합니다. 닫을 때 실제로 초점을 받을 수 있는 요소로 복원합니다.

[TP2406g-06] 중간 · [ModelObjTree.tsx:208](<C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406g/apps/web/src/shell/ModelObjTree.tsx:208>)  
문제: Shift+F10으로 메뉴를 열어도 초점이 트리 행에 남아 직후 Escape로 메뉴를 닫을 수 없습니다. 메뉴 항목의 화살표 탐색과 닫은 뒤 행 초점 복원도 빠져 있습니다.  
근거: 목업 `assets/app.js:3393`·`:3395`·`:3401`.  
제안: 메뉴를 열 때 첫 항목에 초점을 주고, 방향키 탐색과 닫기 후 원래 행으로의 초점 복원을 연결합니다.

[TP2406g-07] 중간 · [ModelTree.tsx:60](<C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406g/apps/web/src/shell/ModelTree.tsx:60>)  
문제: [사전] 탭을 누르면 탭만 바뀌고 검색창으로 초점이 이동하지 않습니다. BH-model-070 시험도 탭 선택만 확인합니다.  
근거: T-P2-406g 할 일 3, BH-model-070, 목업 `assets/app.js:3486`.  
제안: 탭을 직접 활성화하면 검색창으로 초점을 보내고, 기존 시험에서 `document.activeElement`를 확인합니다.

정적 검토만 수행했습니다. 테스트와 브라우저 검증은 미실행입니다. `git diff --check`는 `ViewPop.tsx`와 `gApi.ts`의 파일 끝 빈 줄을 보고했습니다.