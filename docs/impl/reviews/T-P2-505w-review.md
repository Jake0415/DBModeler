치명 0 · 높음 4 · 중간 1 · 낮음 0

T-P2-505w `7bc49fb...ad9ae6e` · outcome `failed`. 읽기 전용으로 목업, 권한 정의, 시험 단언을 대조했습니다. 시험은 실행하지 않았습니다.

[TP2505w-01] 높음 · [FlowBand.tsx:55](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-505w/apps/web/src/pages/standardize/FlowBand.tsx:55)  
문제: 같은 영역에서 [검수 기준 위반 보기]를 눌러도 주소만 `f=rule`로 바뀌고 선택된 칩과 행은 그대로입니다. [표준 맞추기에서 반영]의 `f=todo` 링크도 같은 경로를 탑니다.  
근거: 목업 `assets/app.js` 1878~1890줄은 각 필터로 진입합니다. `StandardizePage.tsx` 83·147줄은 영역이 같으면 화면을 유지하고 `search.f`를 칩의 초깃값으로만 읽습니다.  
제안: 진행 띠의 같은 화면 링크를 기존 칩 변경 동작에 연결하고, 클릭 후 칩과 표시 행을 단언하세요.

[TP2505w-02] 높음 · [StandardizePage.tsx:246](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-505w/apps/web/src/pages/standardize/StandardizePage.tsx:246)  
문제: [닫기] 뒤 초점이 활성 칩 대신 첫 번째 [전체] 칩으로 갑니다. 쉼표로 묶은 `querySelector`는 선택자 우선순위와 관계없이 문서 순서상 첫 일치 요소를 반환합니다.  
근거: BH-standardize-054와 목업 `standardize.html` 132줄은 활성 칩을 먼저 찾습니다. `band-page.test.ts` 67줄의 시험은 [전체]가 활성인 상태에서 시작해 이 차이를 잡지 못합니다.  
제안: 활성 칩을 먼저 조회하고, 다른 칩이 활성인 상태에서 닫은 뒤 초점을 단언하세요.

[TP2505w-03] 높음 · [band.ts:44](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-505w/apps/web/src/pages/standardize/band.ts:44)  
문제: 진행 띠는 판정 행에 등장한 엔터티만 셉니다. 물리명이 있고 속성과 연결 신청이 없는 엔터티는 판정 행을 만들지 않으므로, 이미 등록한 모델에도 ①에서 ‘아직 엔터티가 없습니다’가 표시될 수 있습니다.  
근거: 목업 `assets/app.js` 1863~1865줄은 모델의 자체 엔터티를 직접 셉니다. `packages/rules/src/std-judge.ts` 116~129줄은 위 엔터티에 판정 행을 생성하지 않습니다.  
제안: 모델 기준 엔터티 수를 사용하고, 등록된 엔터티에 판정 행이 없는 경우의 건수와 단계를 검증하세요.

[TP2505w-04] 높음 · [e2e/behaviors/standardize.spec.ts:66](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-505w/e2e/behaviors/standardize.spec.ts:66)  
문제: BH-standardize-054·060의 E2E 단언이 없습니다. 추가된 jsdom 시험은 일부 문구와 상태를 확인하지만, 후보 등록 선택 시 보조화와 판정 생성 중·실패·과거 판에서의 띠 숨김은 화면에서 단언하지 않습니다.  
근거: `standardize.json`의 BH-054·060은 `verify: e2e`이고 시험 계획 §1의 T7이 해당합니다.  
제안: 지정 E2E에 띠 표시·숨김, 닫은 뒤 초점, 용어 신청·후보 등록 선택 시 버튼 모양을 단언하세요.

[TP2505w-05] 중간 · [band-page.test.ts:104](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-505w/apps/web/test/standardize/band-page.test.ts:104)  
문제: ‘승인 띠 [반영]이 보이면 띠 버튼은 보조’ 시험은 승인 띠의 존재와 위치만 확인합니다. 시험 데이터가 ②단계를 만들어 진행 띠에 비교할 버튼도 없습니다.  
근거: BH-standardize-054와 목업 `standardize.html` 128~132줄은 승인 띠가 보이는 동안 진행 띠 버튼을 보조로 표시하도록 규정합니다.  
제안: 승인 띠와 진행 띠 버튼이 함께 보이는 조건에서 두 버튼의 `primary` 상태를 확인하세요.