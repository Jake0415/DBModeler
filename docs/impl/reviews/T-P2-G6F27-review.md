치명 0 · 높음 3 · 중간 4 · 낮음 0

**TPG6F27-01 · 높음 · [model-g6b03.spec.ts:1083](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/e2e/behaviors/model-g6b03.spec.ts:1083)**  
문제 — 194의 두 경우 모두 테이블명 경고와 빈 제약 표를 기대합니다. 첫 경우에는 UK 토스트만 확인하므로 실제 UK가 없거나 컬럼이 틀려도 통과합니다. 둘째 경우에는 불필요한 UK가 남아도 통과합니다.  
근거 — BH-model-194는 자식 FK 컬럼의 UK와 PK가 FK와 정확히 일치할 때의 예외를 요구합니다. `model.html:1180`은 물리명이 없으면 제약 표를 숨깁니다. `2935`의 `every()`는 PK가 비어 있어도 참이고 PK가 FK의 부분집합이어도 참입니다.  
제안 — 물리명이 있는 자식을 준비해 첫 경우의 UK 컬럼과 둘째 경우의 정확한 PK 및 UK 부재를 단언하세요.

**TPG6F27-02 · 높음 · [s07-scope-403.spec.ts:156](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/e2e/scenarios/s07-scope-403.spec.ts:156)**  
문제 — 화면 이동과 직접 호출의 403은 단언하지만, 카탈로그 응답을 한 건도 못 받거나 본문 읽기가 전부 실패해도 이름 숨김 검사가 통과합니다.  
근거 — D-084 ①은 화면과 카탈로그 응답 모두에서 범위 밖 이름을 숨기도록 요구합니다. `screenMoved`는 읽기 실패를 빈 문자열로 바꾸고, 수집한 응답의 존재를 확인하지 않습니다.  
제안 — 대상 카탈로그의 성공 응답과 허용 영역이 든 본문을 확인한 뒤 범위 밖 시스템·영역 이름의 부재를 단언하세요.

**TPG6F27-03 · 높음 · [model-g6b04.spec.ts:602](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/e2e/behaviors/model-g6b04.spec.ts:602)**  
문제 — 249 후반은 갱신이 끝나면 사라지는 버튼을 다시 클릭하고, 클릭 실패를 삼킨 뒤 ‘이미 원본 v2 확정본과 같습니다’ 토스트를 기다립니다. 목업대로라면 이 단계가 실패합니다.  
근거 — `model.html:1224`는 새 확정본이 있을 때만 버튼을 그립니다. `app.js:3322`는 최신 참조의 트리 갱신 항목을 흐리게 하고 이유를 표시합니다.  
제안 — 갱신 뒤 패널 버튼이 사라지고 트리의 갱신 항목에 비활성 이유가 표시되는지 확인하세요.

**TPG6F27-04 · 중간 · [model-g6b06.spec.ts:665](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/e2e/behaviors/model-g6b06.spec.ts:665)**  
문제 — 406에서 비활성 클릭이 명령까지 전달돼도 두 경우 모두 노드 수가 유지됩니다. 명령이 띄우는 이유 토스트는 현재 검사하는 성공 토스트와 달라 통과할 수 있습니다.  
근거·제안 — `app.js:3396`은 메뉴를 열린 채 두고 항목에 초점을 옮깁니다. `model.html:3196`은 명령에 도달하면 이유 토스트를 띄웁니다. 클릭 직후 메뉴 유지와 항목 초점을 확인하세요.

**TPG6F27-05 · 중간 · [model-g6b07-b.spec.ts:418](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/e2e/behaviors/model-g6b07-b.spec.ts:418)**  
문제 — 514의 빈 상태는 안내와 묶음 행이 함께 그려져도 통과합니다. 채운 목록은 고정된 시험 데이터의 건수 대신 임의의 숫자를 허용합니다.  
근거·제안 — `model.html:2423`, `2435`는 실제 건수를 표시하고 목록과 빈 상태를 서로 다른 분기로 렌더링합니다. 빈 상태에선 행 0개, 채운 상태에선 전체 행 1개와 `엔터티 1 · 관계 1`을 단언하세요.

**TPG6F27-06 · 중간 · [model-g6b06.spec.ts:360](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/e2e/behaviors/model-g6b06.spec.ts:360)**  
문제 — 387의 `_(PK|FK)\d*`는 FK 행 하나만 맞아도 통과해 PK 이름이 잘못된 회귀를 잡지 못합니다.  
근거·제안 — F-755가 지정한 `%(TableName)_PK`를 시험 테이블의 실제 물리명으로 계산해 해당 행을 정확히 고르세요.

**TPG6F27-07 · 중간 · [ddl-ms-g6b15.spec.ts:313](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/e2e/behaviors/ddl-ms-g6b15.spec.ts:313) · [req-g6b16-b.spec.ts:81](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/e2e/behaviors/req-g6b16-b.spec.ts:81)**  
문제 — login-018과 SC-31은 ERP 코드가 이미 있는 경우만 처리합니다. 다른 코드가 같은 이름을 쓰면 고정 이름으로 POST해 F-755의 이름 충돌이 남습니다.  
근거·제안 — F-755는 고유 이름을 요구합니다. 계정의 담당 범위를 유지하면서 시험 전용 이름으로 준비하고, 기존 시스템을 재사용할 때는 필요한 설정도 확인하세요.

`1df12095`까지 정적 검토했습니다. 413의 `\s*`는 목업에서 분리된 제목과 본문 사이만 허용합니다. 108b는 합성 클릭이 아무 반응도 일으키지 않으면 후속 화면 단언에서 실패합니다. 검토한 준비 경로는 UI·API·공동 편집을 사용하며 DB 직접 삽입은 확인되지 않았습니다. Playwright는 실행하지 않았습니다.  
**outcome `failed`**