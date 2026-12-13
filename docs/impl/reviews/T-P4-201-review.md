# T-P4-201 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 0363007d)
```
• 치명 0 · 높음 7 · 중간 1 · 낮음 0
  [TP4201-01] 높음 · apps/api/test/org/org-contract.test.ts:44
  T-P4-201 단독 병합은 G4를 통과할 수 없습니다. 0363007d에서 계약 대조 시험 실패 7건을 재현했습니다. org 5건은 새 경로·허
  용 목록·role_change 스키마 차이, approvals 2건은 handover·forName 이력 스키마 차이입니다. api:generate는 앱 OpenAPI를
  읽으므로 현재 문서로는 새 계약의 클라이언트가 생성되지 않습니다. T-P4-202의 앱 계약 반영과 클라이언트 재생성을 묶어 G4
  를 통과시켜야 합니다. 근거는 docs/impl/03-test-plan.md:25, docs/impl/03-test-plan.md:45입니다.
  [TP4201-02] 높음 · packages/domain/src/delegation.ts:75
  위임 등록에 형식은 맞지만 달력에 없는 날짜를 넣으면 VALIDATION_FORMAT 대신 RangeError가 발생합니다. parseDelegationBody
  에 2026-13-01을 전달해 확인했습니다. toISOString() 전에 날짜 유효성을 확인하고 월·일 범위 오류를 시험에 추가해야 합니
  다. 근거는 docs/impl/specs/T-P4-201.md:16의 위임 입력 거절 계약입니다.
  [TP4201-03] 높음 · packages/rules/src/access.ts:111
  등록 당시 내부 계정이던 대리인이 외주로 바뀌어도 같은 결재 역할이 남아 있으면, 종료 작업이 돌기 전까지 실행 판정이 위임
  을 허용합니다. 등록 판정은 내부 계정만 허용하지만 실행 판정은 소속을 재검사하지 않습니다. 또한 등록 시험은 ERP 담당자가
  RQMS 담당자에게 위임하는 것을 허용해 지시서의 ‘같은 범위’ 조건과 다릅니다. 내부 계정 자격은 실행 순간에도 재검사하고,
  담당 범위 조건은 지시서와 목업의 차이를 확정한 뒤 등록·실행·목록 판정에 일관되게 적용해야 합니다. 근거는 docs/ux/29-
  rbac-r2.md:88, docs/impl/specs/T-P4-201.md:16입니다.
  [TP4201-04] 높음 · packages/rules/src/me.ts:30
  F-1260의 요청 창 계약은 조회 범위 밖 시스템의 존재와 이름을 드러낼 수 있습니다. 선택지는 미담당 활성 시스템의 코드와 이
  름을 반환하고, 미리 채우기는 해당 시스템을 찾았을 때만 창을 엽니다. 따라서 범위 밖 시스템과 없는 시스템이 같은 403을 받
  아도 이어지는 요청 창에서 구분할 수 있습니다. 요청 창과 선택지에도 조회 권한을 적용하고, 범위 거부에서 넘어온 값은 사용
  자가 입력한 코드만 그대로 다뤄야 합니다. 근거는 docs/impl/decisions/D-123-p4-start.md:12입니다.
  [TP4201-05] 높음 · packages/api-client/contract/fragments/org.openapi.json:3662
  role_change 계약은 Admin이 설정에서 실제 역할·담당을 바꾼 뒤 요청을 확인하도록 합니다. 그런데 공통 확인 판정은 그 변경
  을 시작 값 불일치로 판단해 요청을 stale로 끝냅니다. users 권한 매핑은 맞습니다. role_change의 처리 완료 조건을 별도로
  정의하고, 요청한 변경을 반영한 뒤 확인하면 ok가 되는 사례를 시험해야 합니다. 충돌하는 판정은 packages/rules/src/
  org.ts:229에 있습니다.
  [TP4201-06] 높음 · packages/rules/src/audit-scope.ts:30
  감리 감사 판정은 rejected·withdrawn도 docDone: true로 받아 결재 이력을 노출합니다. BH-audit-003의 감사 화면은 조회 범위
  안의 done 문서만 표시합니다. 결재함에서 끝난 문서를 열람하는 규칙과 감사 로그의 완료 문서 필터를 구분하고, 승인 완료·반
  려·회수 각각을 범위 표와 시험에 넣어야 합니다. 근거는 docs/ux/mockups/audit.html:55, docs/impl/trace/behaviors/
  audit.json:39입니다.
  [TP4201-07] 높음 · packages/domain/src/ops-goal.ts:4
  운영 목표 계약은 결재 기한 변경이 다음 신청부터 적용된다고 명시하지만, 연결 대상으로 지정한 apprStats는 모든 진행 문서
  에 단일 slaDays를 적용합니다. 새 기한을 넘기면 기존 문서의 기한 초과 판정도 바뀌고, 이전 기한을 넘기면 새 신청에 새 기
  한이 적용되지 않습니다. 문서별 정책 판을 기준으로 할지, 목업처럼 현재 기관 설정을 기준으로 할지 확정하고 계약과 통계 판
  정을 맞춰야 합니다. 근거는 packages/rules/src/appr-stats.ts:89, docs/ux/mockups/assets/app.js:2708입니다.
  [TP4201-08] 중간 · packages/rules/src/delegation.ts:35
  상호 위임 판정이 목업과 양방향으로 다릅니다. 지금 상대가 나에게 위임 중이어도 새 기간이 겹치지 않으면 저장을 허용하고,
  양쪽 모두 미래 예약이어도 기간이 겹치면 차단합니다. BH-mypage-028의 ‘지금 위임 중’ 기준을 적용하거나, 기간 중첩 규칙을
  별도 결정으로 확정하고 두 경계를 시험해야 합니다. 근거는 docs/ux/mockups/mypage.html:308입니다.
  검증은 지정된 5개 시험 파일에서 63건 통과 · 7건 실패였습니다. F-1366 회귀 시험은 통과했고, 기존 p4-101-
  org·approval·actor-409-fragments의 기대값 변경은 항목 추가였습니다. 세션 전용 8개는 계약상 세션 사용자로 대상을 정합니
  다. 0038의 제약·GRANT·되돌리기 중단 조건과 0036·0037 시험의 버전 고정은 정적으로 확인했습니다. DB 통합 시험과 생성 명령
  은 실행하지 않았으며, RED→GREEN은 작업자 기록을 확인했습니다.
```
