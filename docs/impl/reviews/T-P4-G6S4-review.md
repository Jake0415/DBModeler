# T-P4-G6S4 리뷰 기록

## 리뷰 1 (gpt-6.2-sol medium, cf178434)
• 치명 0 · 높음 9 · 중간 2 · 낮음 0
  [TP4G6S4-01] 높음 · e2e/behaviors/p4-g6s4-settings-org.spec.ts:164 · BH-settings-024는 두 행을 동시에 바꿔 같은 값을 기
  대하므로 정책 전체의 수정일을 두 행에 표시해도 통과한다. 한 행만 바꿔 각 행을 감사 기록과 대조하고, 운영 목표는 fixme로
  남겨 통과 집계에서 제외한다.
  [TP4G6S4-02] 높음 · e2e/behaviors/p4-g6s4-settings-org.spec.ts:123 · BH-settings-039는 모델 최종 승인 변경과 감사를 검
  사하지 않는다. 시스템 탭의 변경과 감사를 추가하고, 운영 목표·기관 담당자 알림이 빠진 상태에서 행 전체가 통과로 집계되지
  않게 한다.
  [TP4G6S4-03] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:247 · BH-settings-118은 사업과 사용 기한 입력이 없어도
  통과한다. 사업과 기한이 있는 외주 계정을 열어 두 값까지 확인한다.
  [TP4G6S4-04] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:286 · BH-settings-120은 코드 ERP를 허용하고 권한 목록
  일부만 검사한다. 목업대로 통합ERP와 권한표 기준 목록 전체를 단언하고, 이름 표시 결함이 있는 동안 행 전체의 통과 태그를
  보류한다.
  [TP4G6S4-05] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:314 · BH-settings-126은 중지 시스템의 담당 유지를 검사
  하지 않고 역할 감사 사유는 →만 확인한다. 중지 시스템 배정을 유지하는 저장 사례와 감사의 변경 전후 역할을 단언한다.
  [TP4G6S4-06] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:361 · BH-settings-127은 역할 제거 뒤 API의 비정상 응답
  만 확인해 담당 시스템 축소가 세션을 유지하거나 브라우저가 로그인으로 이동하지 않아도 통과한다. 두 변경을 각각 시험하고
  회수 응답과 로그인 이동을 확인한다.
  [TP4G6S4-07] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:388 · BH-settings-131은 24시간 안내만 확인하고 업무 담
  당자를 초기화해 결재 역할 차단을 검사하지 않는다. 결재 계정에서 실제 만료와 비밀번호 변경 전 결재 차단을 검증하고, 알림
  결함이 남은 동안 전체 통과를 보류한다.
  [TP4G6S4-08] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:234 · BH-settings-130의 삭제 버튼·이력 안내와 BH-
  settings-137의 중지 사유·결재 공백 경고가 빠졌지만 두 행 모두 통과 태그가 붙는다. 해당 동작을 단언할 수 있을 때까지 행
  전체의 통과 태그를 보류한다.
  [TP4G6S4-09] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:505 · BH-settings-079는 DB UPDATE가 필요해 도달 불가로
  분류했지만, 지시서는 직접 INSERT를 금지하며 e2e/behaviors/p4-304-login-sso.spec.ts:156에 인증 유형 갱신과 모의 IdP 선례
  가 있다. 그 방식으로 SSO Admin을 준비해 저장 거절 문구와 409 사유를 검증한다.
  [TP4G6S4-10] 중간 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:456 · 잠금 해제·재사용·중지 감사는 다른 계정에 같은 동
  작이 기록돼도 통과한다. 감사의 target에 대상 계정 ID까지 확인한다.
  [TP4G6S4-11] 중간 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:282 · BH-settings-139는 삭제 화면 부재로만 분류했지만
  목업도 실행자 자신의 삭제 버튼을 숨기고 실행자를 Admin 수에 포함한다. 마지막 Admin 분기는 삭제 화면 부재와 구분해 도달

판정(D-157): 높음 01 · 03 · 05 · 06 · 08 · 09 → G6S4 수정 1, 02 · 04 · 07 → T-P4-G6S7(같은 행 제품 수정), 중간 10 · 11 → F-1505 · F-1506.

## 재리뷰 1 (gpt-6.2-sol medium, 82929e26) — 통과
• 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과
  • 01 fixme 정당 · e2e/behaviors/p4-g6s4-settings-org.spec.ts:200 · 시험은 두 행을 따로 바꿔 각 행의 최신 감사와 대조합
    니다. 현재 화면은 정책 전체의 마지막 변경값을 두 행에 표시합니다.
  • 03 고침 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:236 · 외주 계정의 사업과 사용 기한을 화면에서 단언합니다.
  • 05 고침 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:408 · 중지된 시스템의 담당 배정이 저장 후 유지되는지와 역할 감
    사의 변경 전후 값을 단언합니다.
  • 06 고침 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:443 · 역할 제거와 담당 시스템 축소 각각에서 401
    SESSION_REVOKED와 로그인 이동을 확인합니다.
  • 08 fixme 정당 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:305 · 130·137 태그를 통과 시험에서 제거했습니다. 삭제·이
    력 안내와 중지 사유·결재 공백 경고는 fixme에 남겼습니다.
  • 09 fixme 정당 · apps/api/src/iam/user-input.ts:125 · 사용자 등록·수정 API는 인증 유형 입력을 받지 않으며, 기존 SSO 시
    험은 DB UPDATE로 인증 유형을 설정합니다.
  82929e26을 정적으로 재리뷰했습니다. E2E는 작업자 실행 기록을 확인했으며 재실행하지 않았습니다.

판정: 통과 · 병합. 01(024 행별 마지막 변경)은 제품 결함으로 T-P4-G6S7에 넣음. 09(079)는 인증 유형 변경 API가 없어 F-1515(P5).
