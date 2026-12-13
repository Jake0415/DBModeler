# T-P4-106 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 c90acfc1)
```
• 치명 0 · 높음 4 · 중간 2 · 낮음 0
  [TP4106-01] 높음 · apps/web/src/pages/approvals/ConfirmBox.tsx:170
  일반 사용자가 본인의 이름·부서 수정 요청을 열면 취소 버튼이 보이지만, 버튼은 settings 또는 users 권한이 필요한 관리
  용 API를 호출해 403을 받습니다. 화면에는 신청자 본인에게도 “신청한 사람만 요청을 취소할 수 있습니다”가 표시됩니다.
  계약에 따라 profile 요청은 orgWithdrawMyProfileRequest에 requestId와 If-Match를 보내도록 분기해야 합니다. 근거는
  packages/api-client/contract/fragments/org.openapi.json:2388 및 :3349입니다.
  [TP4106-02] 높음 · apps/web/src/pages/approvals/ConfirmBox.tsx:218
  확인 요청 탭에 목업의 scroll 클래스가 빠졌습니다. 목록이 길거나 상세의 사유·변경 표가 길면 고정 높이 앱 프레임이 하
  단을 잘라 목록 행이나 확인·거절·취소 버튼에 스크롤로 접근할 수 없습니다. 목업과 같이 #arview를 스크롤 영역으로 만들
  어야 합니다. 근거는 docs/ux/mockups/approvals.html:134 및 apps/web/src/styles/neodb.css:358입니다.
  [TP4106-03] 높음 · apps/web/src/pages/approvals/ConfirmBox.tsx:73
  관리용 목록은 첫 200건만 읽고 nextCursor를 버립니다. 201번째 이후의 열람 가능 요청은 목록에서 열 수 없고, 해당 요청
  의 ar= 링크를 열면 첫 번째 요청의 상세가 표시됩니다. 계약의 커서로 후속 페이지를 열 수 있게 하고, 주소로 지정된 요청
  이 첫 페이지 밖에 있을 때도 해당 요청을 찾아야 합니다. 근거는 packages/api-client/contract/fragments/
  org.openapi.json:4376 및 docs/impl/trace/behaviors/approvals.json:1953입니다.
  [TP4106-04] 높음 · e2e/behaviors/p4-106-approvals-confirm.spec.ts:7
  필수 E2E 사례가 빠졌습니다. 151은 단위 시험에만 있고, 145는 ar=만 열어 행 클릭·Enter를 검증하지 않습니다. 147은 대기
  중 안내를 확인하지만 expired 배지를 검증하지 않고, 156은 권한 없는 계정과 신청자가 아닌 취소 갈래를 검증하지 않습니
  다. 152~154도 결과 알림과 153의 감사 기록을 확인하지 않습니다. 실제 동작을 단언하고, 151처럼 현재 서버 열람 규칙상
  대기 행을 볼 수 없는 갈래는 사양 판정을 받아야 합니다. 근거는 docs/impl/03-test-plan.md:8 및 docs/impl/trace/
  behaviors/approvals.json:1950입니다.
  [TP4106-05] 중간 · apps/web/src/pages/approvals/ConfirmBox.tsx:162
  처리 직전 목록 재조회가 실패해도 refetch() 결과의 캐시된 data를 사용합니다. 오래된 대기 행으로 처리를 이어갈 수 있
  고, 데이터가 없으면 조회 실패를 “이미 처리된 요청”으로 표시합니다. 재조회 성공을 확인한 뒤에만 처리를 진행하고, 실패
  하면 조회 오류를 표시해야 합니다.
  [TP4106-06] 중간 · apps/web/src/pages/approvals/confirmRules.ts:62
  변경 상세에서 담당 시스템과 모델 확정 최종 승인 대상에 이름 대신 코드를 표시합니다. 목업은 담당 시스템을 표시 이름으
  로 변환하고, 모델 확정 최종 승인 대상도 이름을 찾을 수 있으면 이름을 사용합니다. 조회 가능한 이름을 우선 표시하고 찾
  을 수 없는 값은 코드로 표시해야 합니다. 근거는 docs/ux/mockups/approvals.html:226입니다.
  F-1367 띠는 위치·권한·문구·링크가 목업과 일치하며, 기존 BH-approvals-009 E2E가 DA·Admin 표시, 모델러 미표시, 링크 이
  동을 단언합니다. 기존 시험 단언 약화나 새 E2E의 직접 DB 삽입은 확인되지 않았습니다. 받는 사람 소속·계정 기한은 계약
  에 필드가 없는 것으로 기록합니다.
  c90acfc1 정적 리뷰와 git diff --check를 마쳤습니다. 단위 시험·E2E는 이 세션에서 재실행하지 않았으며, 커밋의 G1 기록
  에서 RED→GREEN 및 변경 파일 커버리지는 확인되지 않았습니다.
```

판정(조정자): 높음 01 ~ 04 → 수정 1(medium). 중간 05 · 06 → 같은 파일이라 함께 고치면 좋고, 안 하면 F-1384 · F-1385. 04의 151은 시험 계정을 API로 만들어 E2E로 보고, 서버 열람 규칙이 대기 행을 숨기면 단위 시험 + 보고(조정자 G6 판정).
