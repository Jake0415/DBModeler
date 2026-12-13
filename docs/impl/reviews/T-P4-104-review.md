# T-P4-104 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 c537ac67)
```
• 치명 0 · 높음 5 · 중간 1 · 낮음 0
  [TP4104-01] 높음 · apps/web/src/pages/settings/ProfileRequest.tsx:108
  요청 A의 승인·거절 창을 열어 둔 사이 목록이 갱신되어 요청 B가 들어오면, 열린 창의 확정 버튼이 B의 ID와 If-Match를 보
  냅니다. 거절 창에 A를 보고 입력한 사유도 B에 전달됩니다. docs/ux/mockups/settings.html:741의 F11-05에 따라 창을 열
  때 요청 ID와 버전을 고정하고, 확정 전에 요청이 바뀌었으면 창을 닫고 다시 확인하도록 안내해야 합니다.
  [TP4104-02] 높음 · apps/web/src/pages/settings/UserPanel.tsx:236
  역할 영향 조회는 기존 기한으로 첫 기관 담당자 여부를 판단하지만, 실제 저장은 수정할 기한으로 판단합니다. 기관 담당자
  가 0명일 때 이미 만료된 계정의 기한을 연장하면서 기관 담당자 역할을 추가하면, 실제 저장은 첫 지정으로 처리할 수 있지
  만 화면은 ‘확인할 기관 담당자가 없습니다’에서 멈춥니다. BH-settings-112와 N-01에 맞게 영향 조회와 저장이 같은 변경
  후 기한을 쓰도록 계약을 맞춰야 합니다. apps/api/src/org/admin-requests.service.ts:342 · apps/api/src/iam/
  users.service.ts:283
  [TP4104-03] 높음 · apps/web/src/pages/settings/UserPanel.tsx:243
  영향 조회가 진행 중일 때 양식 입력을 바꿀 수 있습니다. 예를 들어 담당 시스템의 영향을 조회하는 동안 DA를 추가하면,
  먼저 요청한 담당 시스템의 영향 띠가 뒤늦게 뜹니다. ‘이대로 저장’은 최신 양식을 보내므로 화면에 표시되지 않은 역할 변
  경까지 제출됩니다. BH-settings-106에 맞게 요청 당시 양식과 현재 양식이 다르면 응답을 폐기하고, 확정 시에도 같은 양식
  인지 확인해야 합니다.
  (04 ~ 06은 리뷰어가 다시 적은 것)
  [TP4104-04] 높음 · userRules.ts:59 — 기존 DA 담당 시스템만 넓히면 role_widen 요청이 생기지만 pendingRoles가 비어 목록 배지 · '확인 대기' 칩에서 빠짐(BH-settings-110 · app.js:1474).
  [TP4104-05] 높음 · e2e/behaviors/settings-users-p4.spec.ts:115 — D-132 ②의 BH-settings-015 ~ 017 거절 경로 없음, 018이 실제 인계 · 내부 계정 사업 연결 해제를 단언하지 않음.
  [TP4104-06] 중간 · settings-users-p4.spec.ts:258 — BH-settings-135 실제 결재 건수를 E2E로 단언하지 않음(단위 모의만).
```

판정(조정자): 높음 01 ~ 05 → 수정 1(medium). 02는 서버 영향 조회가 수정 전 기한을 써서 생긴 계약 불일치 → D-137로 이 수정에 apps/api 한 곳(role-impact 입력에 수정할 기한)을 허락. 06 중간은 함께, 아니면 F-1389.

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 2f1592c2)
```
status: running
source: screen
cursor: 0
oldest cursor: 0
latest cursor: 0
warning: older output is no longer retained
  • 01 고침 · apps/web/src/pages/settings/ProfileRequest.tsx:128 — 승인·거절 창을 열 때 요청 ID와 버전을 고정합니다. 목록
    갱신으로 요청이 달라지면 창을 닫고 재확인을 안내하며, 두 경로 모두 변경 API를 호출하지 않는 단위 시험이 있습니다.
  • 02 일부 · apps/api/src/org/admin-requests.service.ts:343 — 만료 계정의 기한을 직접 연장하는 경로는 고쳤습니다. 조회·
    등록·수정이 gateAfterChange를 공유하고, API 변경은 D-137 범위 안입니다. 편집 중 서버에서 기한만 갱신되는 경로에는 불
    일치가 남습니다. 아래 R01에 기록했습니다.
  • 03 고침 · apps/web/src/pages/settings/UserPanel.tsx:245 — 조회 중 양식이 바뀌면 응답을 버리고, ‘이대로 저장’ 직전에도
    양식이 같은지 검사합니다. 시험의 응답 완료 확인은 아래 R03에 기록했습니다.
  • 04 일부 · 높음 · apps/web/src/pages/settings/SettingsPage.tsx:79 — 요청을 만든 Admin에게는 담당 확대가 배지와 필터에
    잡힙니다. 다른 Admin에게는 대기 요청 API가 해당 행을 숨기고 pendingRoles도 비어 있어, BH-settings-110의 배지와 필터가
    여전히 누락됩니다. 요청 상세의 열람 범위를 유지하면서 사용자 목록에 권한 범위에 맞는 대기 여부를 제공하고, 다른 Admin
    으로 검증해야 합니다. apps/api/src/org/org-store.ts:67
  • 05 일부 · e2e/behaviors/settings-users-p4.spec.ts:352 — 015·017 거절 문구와 018의 실제 신청자 변경·외부 계정 중지·내
    부 계정 연결 해제를 단언합니다. 016은 실행 중인 Admin이 중지 대상에서 제외되므로 정상 API 자료로 해당 분기를 만들 수
    없다는 설명이 타당합니다. 규칙 단위 시험에 last_admin 분기가 있고, 화면 시험에 409 문구 단언이 있습니다. packages/
    rules/src/org.ts:309, packages/rules/test/p4-101-org.test.ts:253, apps/web/test/settings-org-p4.test.ts:295
  • 06 안 고침 · 이관 · e2e/behaviors/settings-users-p4.spec.ts:284 — 실제 결재 건수 단언은 빠져 있습니다. F-1389 이관은
    수정 지시서가 허용합니다. 커밋에서 이관 보고를 확인했고, 후속 목록의 등록은 확인하지 못했습니다.
  새 지적
  • [TP4104-R01] 높음 · apps/web/src/pages/settings/userRules.ts:459 — 기관 담당자가 0명일 때 만료 계정의 역할만 편집하는
    사이 다른 Admin이 기한을 연장하면, 영향 조회는 양식에 남은 옛 만료일을 보냅니다. 실제 PATCH는 사용자가 건드리지 않은
    기한을 생략하므로 서버의 연장된 기한으로 첫 지정을 판단합니다. 이 수정으로 화면에서 ‘확인할 기관 담당자가 없습니다’가
    표시되어 저장이 막힐 수 있습니다. D-137에 맞춰 editPatch가 정한 until을 영향 조회에도 사용하고, 편집 중 목록 갱신 사
    례를 추가해야 합니다. apps/web/src/pages/settings/userRules.ts:321
  • [TP4104-R02] 중간 · 후속 · e2e/behaviors/settings-users-p4.spec.ts:399 — BH-settings-018 시험은 신청자가 바뀌었는지
    확인하지만, 인계 이력이나 원 신청자 기록이 빠져도 통과합니다. 승인 상세 응답의 이력에서 인계 기록과 원 신청자 ID를 단
    언해야 합니다. docs/impl/trace/behaviors/settings.json:259
  • [TP4104-R03] 중간 · 후속 · apps/web/test/settings-users-p4.test.ts:457 — 지연 응답 시험은 50ms 뒤에 DOM을 검사해, 응
    답 처리가 그보다 늦으면 회귀를 놓칠 수 있습니다. 응답 처리 완료를 기다린 뒤 띠·오류·저장 호출이 없음을 확인해야 합니
    다.
  2f1592c2의 정적 재리뷰와 git diff --check를 마쳤습니다. 기존 단언의 약화는 확인되지 않았고, 등록 영향 조회는 toEqual을
  유지하면서 until을 추가했습니다. 변경된 E2E의 자료는 API로 준비하며 DB 직접 삽입이 없습니다.
  보고된 사용자 E2E 1건은 F-1387과 일치합니다. F-1386은 기관 설정 E2E의 별도 실패입니다. 두 건 모두 102f 담당으로 보는 것
  이 타당하며, 이번 리뷰에서 시험은 재실행하지 않았습니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-108 · Retrieve and follow Orca task
```

판정(조정자): 04 일부(높음 — 다른 Admin에게 배지 · 필터 빠짐) · 새 R01 높음(수정 1 회귀 — 영향 조회 until) → 수정 2(medium, [D-141](../decisions/D-141-p4-104-pending-flag.md)). 06 → F-1389 타당. R02 · R03 중간 → F-1393 · F-1394.

## 재리뷰 2 (gpt-6.2-sol · medium, 커밋 d56ec016)
```
• 치명 0 · 높음 0 · 중간 1 · 낮음 0
  • TP4104-04 고침 · apps/web/src/pages/settings/userRules.ts:63 · 요청을 열람할 수 없는 다른 Admin에게도 담당 넓히기
    의 ‘확인 대기’ 배지와 필터가 표시됩니다.
  • TP4104-R01 고침 · apps/web/src/pages/settings/UserPanel.tsx:246 · 영향 조회가 editPatch의 until을 따릅니다. 편집
    중 다른 Admin이 기한을 연장해도 사용자가 기한을 건드리지 않았다면 영향 조회와 PATCH 모두 until을 생략합니다.
  • [TP4104-R02] 중간 · 후속 · apps/web/src/pages/settings/userRules.ts:64 · 사용자 목록을 읽은 직후 다른 화면에서 담
    당 넓히기 요청을 처리하고 30초 이내에 사용자 탭으로 돌아오면, 대기 요청 목록이 갱신돼도 캐시된 pendingWait: true
    때문에 배지와 필터에 해당 사용자가 남습니다. BH-settings-083에 맞게 사용자 탭에 돌아올 때 pendingWait를 담은 목록
    도 갱신해야 합니다.
  D-141 범위에서 새 필드는 불리언이며 요청 ID·내용·신청자는 포함하지 않습니다. 사용자 목록과 상세 모두 users 권한 가드
  와 서비스 재검사를 거칩니다. 기존 단언 약화와 신규 E2E의 DB 직접 삽입은 확인되지 않았습니다.
  BH-settings-157/158의 E2E 1건 실패는 기존 서버 감사 이름 차이로 분류하는 것이 타당합니다. 저장된 결과에서 승인 감사
  이름 단언 실패를 확인했고, 102f의 453e7cf7에는 승인·거절 두 이름의 수정이 있습니다. 병합 후 E2E는 재실행하지 않았습
  니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-108 · 확인해 Orca 작업 지시
```

판정(조정자): 통과(높음 0). 중간 R02(pendingWait 캐시) → F-1398. 102f 뒤 병합.
