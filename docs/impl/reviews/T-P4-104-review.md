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
