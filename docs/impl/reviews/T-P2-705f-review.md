• 치명 0 · 높음 3 · 중간 2 · 낮음 0
outcome: failed · T-P2-705f 최초 리뷰 · ead7c22...7d9f520
[TP705f-01] 높음 · ModelFlowBand.tsx:46 (apps/web/src/pages/model/ModelFlowBand.tsx:46)
• 문제 — 판정이 ready에 도달하면 자동 조회가 끝납니다. 같은 영역에서 엔터티나 속성 이름을 바꿔도 조회 키와 활성 조건이 그대로여서 ②·③ 건수와 현재 단계가 이전
  값에 머뭅니다. 첫 응답이 stale일 때도 다시 읽지 않습니다.
• 근거 — BH-model-472와 02-flows.md 433줄은 편집 후 건수 갱신과 표준 맞추기 화면과의 일치를 요구합니다. StandardizePage.tsx 131~138줄은 building과 stale을 모
  두 다시 읽습니다.
• 제안 — 문서 변경이 서버에 반영되면 판정 머리를 다시 읽고, building·stale 재조회는 영역 변경이나 조회 비활성화 시 정리하세요.
[TP705f-02] 높음 · ModelPage.tsx:1055 (apps/web/src/pages/model/ModelPage.tsx:1055)
• 문제 — 모델러의 띠에 주 버튼이 나타나도 머리의 [확정 신청]이 주 버튼으로 남습니다. confirmHostOf가 flowbandPrimary를 항상 false로 전달합니다.
• 근거 — BH-model-498과 model.html 492줄은 띠에 주 버튼이 있을 때 머리의 [확정 신청]을 보조 버튼으로 표시하고, 띠를 닫으면 되돌리도록 정합니다.
• 제안 — 띠에 주 버튼이 실제로 보이는지를 기존 flowbandPrimary 계약에 연결하세요.
[TP705f-03] 높음 · ModelPage.tsx:1100 (apps/web/src/pages/model/ModelPage.tsx:1100)
• 문제 — 첫 결재 중 제출본을 열람할 수 없는 사용자에게 빈 조회 전용 문서가 열리면, 진행 띠가 이를 엔터티 0개인 ①단계로 표시합니다. 현재 숨김 조건은 ?snap= 주
  소만 검사합니다.
• 근거 — 02-flows.md 433줄과 목업 assets/app.js 1862·1876줄은 제출본 열람 제한 상태에서 띠를 숨깁니다. docSource.ts 44~45줄은 첫 확정본이 없는 reviewHidden
  상태를 빈 문서로 엽니다.
• 제안 — 기존 문서 열람 판정을 띠 표시 조건에 연결해 reviewHidden과 열람 판정 대기 동안 띠를 숨기세요.
[TP705f-04] 중간 · ModelPage.tsx:1076 (apps/web/src/pages/model/ModelPage.tsx:1076)
• 문제 — 실시간으로 결재 잠금이 도착하면 머리와 편집 도구는 즉시 잠기지만, 진행 띠는 버전 목록이 갱신될 때까지 기존 활성 버튼을 표시합니다. 목록 재조회가 실
  패하면 그 상태가 지속됩니다.
• 근거 — BH-model-492는 결재 중인 모델러에게 흐린 버튼과 이유를 요구합니다. ModelHead.tsx 24~26줄은 실시간 잠금 상태를 즉시 반영합니다.
• 제안 — 현재 버전의 review·confirmed 세션 잠금을 띠 상태에도 우선 적용하고, 버전 목록 응답이 지연되는 경우를 시험하세요.
[TP705f-05] 중간 · ModelPage.tsx:1058 (apps/web/src/pages/model/ModelPage.tsx:1058)
• 문제 — check=1로 열린 패널을 닫아도, 같은 주소에서 버전이나 문서 원본이 바뀌어 ModelEditor가 다시 마운트되면 패널이 다시 열립니다. 이동을 기억하는 ref가 편
  집기와 함께 초기화됩니다.
• 근거 — 작업 지시의 ‘이동마다 한 번’ 조건과 ModelPage.tsx 205·211줄의 세션 교체 경로입니다. 새 시험은 최초 진입과 같은 화면 링크를 확인하지만, 닫은 뒤 같은
  주소에서 세션이 교체되는 경우는 다루지 않습니다.
• 제안 — 이동 소비 상태를 편집기 세션보다 상위에 두고, 같은 이동에서 재마운트될 때는 닫힌 상태가 유지되며 새 이동에서는 다시 열리는지 확인하세요.
FK 후보 집계는 추가·되살림 테이블에서 new·take 관계가 덮는 컬럼을 제외합니다. 기존 presence 처리 경로에는 직접 변경이 없습니다. 작업 지시서 파일 두 개는 워크
트리에서 찾을 수 없어 대화에 제공된 지시를 기준으로 삼았습니다. git diff --check는 통과했고 런타임 시험은 실행하지 않았습니다.
