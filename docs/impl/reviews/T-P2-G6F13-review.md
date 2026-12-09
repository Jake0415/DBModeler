치명 0 · 높음 4 · 중간 1 · 낮음 0

**[TPG6F13-01] 높음 · [scripts/states-gen.mjs](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f13/scripts/states-gen.mjs:119)**  
문제 — `MS-approvals-3·4`가 결재선의 현재 단계를 확인하지 않습니다. 3은 단계 단언이 없고, 4의 ‘최종 승인’은 비활성 단계에도 표시됩니다. 현재 단계 표시가 사라져도 ‘내 차례’와 결재선 제목이 남으면 통과합니다.  
근거 — TPG6B15-07, `requirements.json:2674·2689`, `DocPanel.tsx:144–150·745–747`.  
제안 — 상세 패널에서 `aria-current="step"`인 항목을 찾아 각각 ‘DA 승인’과 ‘최종 승인’을 확인합니다.

**[TPG6F13-02] 높음 · [e2e/states/state-check.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f13/e2e/states/state-check.ts:285)**  
문제 — `MS-model-4`가 정확한 이름으로 ‘모델 확정 신청’을 찾지만 실제 버튼 이름은 ‘확정 신청’ 계열입니다. 예시 띠가 남은 채 확정 신청 버튼이 활성화되어도 검색 결과가 0개여서 통과합니다.  
근거 — TPG6B15-09, `states-gen.mjs:123`, `mockups/model.html:45·487·2820`, `confirmRules.ts:196–215`.  
제안 — 모델 머리의 실제 확정 신청 버튼을 식별하고 숨김 또는 비활성 상태를 확인합니다.

**[TPG6F13-03] 높음 · [scripts/states-gen.mjs](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f13/scripts/states-gen.mjs:127)**  
문제 — `MS-dictionary-2`는 바구니와 ‘도메인’ 선택 상태만 확인합니다. 도메인 입력 폼이 숨겨져도 선택 버튼이 눌린 상태면 통과합니다.  
근거 — TPG6B15-10, `requirements.json:3020`, `mockups/dictionary.html:135–143·823`.  
제안 — 바구니 안에서 ‘도메인 그룹’이나 ‘논리 타입’처럼 도메인 폼 고유 입력란이 보이는지 확인합니다.

**[TPG6F13-04] 높음 · [scripts/states-gen.mjs](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f13/scripts/states-gen.mjs:24)**  
문제 — `MS-dictionary-4`는 검색 제목과 기본 목록에도 나오는 항목 하나로 통과합니다. `MS-standardize-2`는 예외 칩이 눌린 상태에서 비교용 행 하나의 부재만 확인하므로 다른 비예외 행이 남아도 통과합니다. `MS-standardize-3`은 페이지 어디에서든 영역명 문구가 보이면 가져오기 완료 띠가 없어도 통과합니다.  
근거 — TPG6B15-10, `states-gen.mjs:43·125`, `mockups/dictionary.html:313–319`, `mockups/standardize.html:42–43·118–123·292`.  
제안 — 사전 결과 표에서 검색 대상과 제외 대상을 확인하고, 표준 맞추기 결과 행의 판정을 검사하며, 완료 문구는 가져오기 띠 안에서 확인합니다.

**[TPG6F13-05] 중간 · [e2e/states/mock-data.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f13/e2e/states/mock-data.ts:272)**  
문제 — 리스크 v2는 편집 상태만 아니면 기존 문서를 재사용합니다. 이전 실행 뒤 v2를 승인했다면 다음 실행은 확정본을 검토 중 상태의 데이터로 넘깁니다.  
근거 — 작업 지시서 ‘시험 데이터 준비’, `g6b-ledger.md:21`, `requirements.json:2674·3393`.  
제안 — 재사용 전에 v2가 `review`이고 결재가 DA 단계인지 확인합니다. 현재 상태로 목표 상태를 준비할 수 없으면 준비 단계에서 이유를 명시합니다.

**outcome `failed`** · 읽기 전용으로 리뷰했습니다. 생성 결과는 커밋된 spec과 일치했고, 실행 선언 36개와 `fixme` 48개를 확인했습니다. P3 이후와 F-238 행은 `fixme`로 유지됐습니다. Playwright는 실행하지 않았습니다.