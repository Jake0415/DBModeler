# T-P4-109f 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 045c37c3)
```
• 치명 0 · 높음 1 · 중간 1 · 낮음 1
  [TP4109f-01] 높음 · apps/web/src/pages/outputs/outputsRules.ts:152
  주소로 연 확정본의 결재 문서를 열람할 수 없어 서버가 docId: null을 반환해도, DDL 카드는 주소의 문서 번호를 &snap= 링크
  에 다시 넣습니다. 확정본 열람과 결재 문서 번호 표시는 별도 판정입니다. F-449와 D-146에 맞춰 서버가 반환한 opened.doc를
  사용하고, 값이 null이면 &ver=N으로 연결하세요. 이 경우를 회귀 시험에 추가하세요.
  [TP4109f-02] 중간 · apps/web/src/pages/import-excel/importRules.ts:277
  건너뜀 근거를 만들 때 숨김 안내 문구가 영역명이나 엔터티명에 포함되어도 그 위치에서 줄을 나눕니다. 이름 안의 (물리명 일
  치), 도 근거 끝으로 해석해 이름을 바꿉니다. docs/ux/mockups/import-excel.html:470처럼 이름을 그대로 유지하려면 일치 항
  목을 구조화된 값으로 받아 한 항목씩 표시하세요.
  [TP4109f-03] 낮음 · apps/web/src/pages/import-excel/importRules.ts:258
  테이블 탭이 문제 탭의 긴 오류 문구를 그대로 사용합니다. 목업은 대소문자 충돌과 시스템 내 물리명 충돌에 각각 별도의 짧은
  근거를 표시합니다. docs/ux/mockups/import-excel.html:341, docs/ux/mockups/import-excel.html:353에 맞춰 두 코드의 테이블
  탭 문구를 구성하세요.
  D-145의 tblRow 변경은 첫 번째 셀로 검색 범위를 좁혔으며 기존 단언을 유지했습니다. git diff --check는 통과했고 단위 시험
  과 E2E는 실행하지 않았습니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-110 · Orca 작업 지시 확인
```

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 ec6bb989) — 통과
```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
  • 01 고침 · apps/web/src/pages/outputs/outputsRules.ts:153 · 서버가 docId: null을 반환하면 DDL 카드가 문서 번호 없이
    &ver=N으로 연결됩니다. 회귀 시험에 링크 단언을 추가했습니다.
  • 03 고침 · apps/web/src/pages/import-excel/importRules.ts:274 · 대소문자 충돌과 같은 시스템 내 물리명 충돌에 목업과
    같은 짧은 근거를 표시합니다.
  • D-146 고침 · e2e/behaviors/p4-109-area.spec.ts:160 · tview 배지가 정확히 v2 확정본이고 A.d2를 포함하지 않음을 각각
    단언합니다. 문서를 볼 수 있는 계정의 문서 번호 단언도 유지했습니다.
  ec6bb989의 변경분을 검토했습니다. git diff --check는 통과했고, 단위 시험과 E2E는 실행하지 않았습니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-110 · Retrieve Orca task brief
```
