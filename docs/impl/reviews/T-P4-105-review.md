# T-P4-105 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 22848e2c) — 높음 4 · 중간 2 → 수정 1
```
• 치명 0 · 높음 4 · 중간 2 · 낮음 0
  • [TP4105-01] 높음 · apps/web/src/pages/settings/system/SystemTab.tsx:215
    최종 승인 끄기 요청의 응답이 오기 전에 뒤로가기로 같은 설정 화면의 다른 탭에 이동하면, 폼이 닫혀 setFin이 초안에 반영
    되지 않습니다. 서버에 확인 요청이 생성됐는데도 시스템 탭을 다시 열면 끄기가 미저장 변경으로 남아 중복 요청 409를 받을
    수 있습니다. 요청 성공과 no_confirmer 처리를 공유 SysDrafts에 반영하고, 요청 이후에 편집한 값은 보존하세요. 근거는
    sysDrafts.ts:5와 BH-settings-052입니다.
  • [TP4105-02] 높음 · apps/web/src/pages/settings/system/SystemTab.tsx:352
    사유 창에서 확인을 누른 뒤 PATCH 응답을 기다리는 동안에도 취소 버튼과 Esc가 동작합니다. 서버가 요청을 접수할 수 있는
    데 화면은 “확인 요청을 만들지 않았습니다”라고 안내합니다. 응답을 기다리는 동안 두 닫기 경로를 막으세요. 근거는 org/
    OrgTab.tsx:132, org/OrgTab.tsx:185와 BH-settings-052입니다.
  • [TP4105-03] 높음 · apps/web/src/pages/settings/perms/permsRules.ts:32
    감리의 감사 로그 칸에 ‘전체’ 배지가 나오지만 같은 행의 참고 문구와 실제 API는 감리 단독의 조회 범위를 제한합니다. 공
    용 규칙에서 감리의 범위를 표현하고 칸과 시험 기대값을 ‘조회 범위’로 맞추세요. 근거는 docs/ux/15-rbac.md:50과 apps/
    api/src/audit/scope.ts:14입니다.
  • [TP4105-04] 높음 · e2e/behaviors/p4-105-settings-sys-perms.spec.ts:183
    BH-settings-064의 등록 성공 시험은 필수인 ‘(지금 시스템) 시스템 홈’ 버튼을 확인하지 않습니다. 혼용할 수 없는 경로를
    안내하는 문구만 검사하고, 실제 등록 코드도 토스트 문구만 보냅니다. 현재 시스템 홈 액션을 제공하고 그 대상으로 이동하
    는지 검증하세요. 근거는 docs/impl/trace/behaviors/settings.json의 BH-settings-064와 apps/web/src/pages/settings/
    system/SystemDialogs.tsx:68입니다.
  • [TP4105-05] 중간 · apps/web/src/pages/settings/perms/permsRules.ts:58
    최종 승인 참고 문구에 업무 검토 승인자도 최종 승인할 수 없다는 조건이 빠졌습니다. 업무 담당자와 기관 담당자를 겸임한
    사용자가 화면 안 구에 업무 검토 승인자도 최종 승인할 수 없다는 조건이 빠졌습니다. 업무 담당자와 기관 담당자를 겸임한
    사용자가 화면 안내만 보고 자신이 검토한 문서를 최종 승인할 수 있다고 해석할 수 있
    표시하세요. 근거는 docs/ux/15-rbac.md:65와 packages/rules/src/access.t
  • [TP4105-06] 중간 · e2e/behaviors/p4-105-settings-sys-perms.spec.ts:265
    BH-settings-075의 fixme 본문은 권한을 회수하지 않고 변경 없는 폼에서 저장을 누릅니다. 대체 단위 시험도 시스템 정보
    장 대신 명명 템플릿 저장의 403을 확인합니다. BH-settings-142 역시 비권한 계정의 403 시험에 붙어 있으므로 그 시험에
```

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 a2dcc358 · 0716869c) — 통과(중간 1 → F-1435)
```
• 치명 0 · 높음 0 · 중간 1 · 낮음 0
  • TP4105-01 고침 — 확인 요청 성공과 no_confirmer 응답을 공유 초안에 반영합니다. 명명 템플릿 편집은 유지합니다.
  • TP4105-02 고침 — PATCH 응답을 기다리는 동안 사유 창의 취소 버튼과 Esc로 창을 닫을 수 없습니다.
  • TP4105-03 고침 — 감리의 감사 로그 칸이 공용 판정에 따라 ‘조회 범위’를 표시합니다. 감사 로그 API와 화면의 권한 판정
    은 기존과 동일하며, PERMS의 역할과 범위 값도 동일합니다.
  • TP4105-04 고침 — 등록 알림에 기존 시스템의 홈 버튼을 추가했고, E2E에 버튼 표시와 클릭 후 URL 검증을 추가했습니다.
    e2e/behaviors/p4-105-settings-sys-perms.spec.ts:204
  [TP4105-R101] 중간 · 후속 · apps/web/src/pages/settings/perms/PermsTab.tsx:30
  감리의 감사 로그 배지에 마우스를 올리면 ‘담당 시스템만’이라는 공통 도움말이 표시됩니다. 실제 API는 기록 유형으로 필
  터링하므로, 감사 로그 행에는 기관 관리 기록이 제외된다는 전용 도움말을 표시하는 편이 정확합니다. apps/api/src/audit/
  audit-log.service.ts:60 · docs/ux/15-rbac.md:50
  두 커밋의 정적 리뷰와 git diff --check를 완료했습니다. 단위 테스트와 E2E는 실행하지 않았습니다.
```
