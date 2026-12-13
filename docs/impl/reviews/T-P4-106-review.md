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

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 c8419602)
```
• 치명 0 · 높음 3 · 중간 1 · 낮음 0
  c8419602 수정 1 재리뷰. git diff --check는 통과했습니다. 단위 시험과 E2E는 재실행하지 않았습니다.
  • TP4106-01 고침 — 일반 사용자의 이름·부서 요청 취소가 requestId와 If-Match를 보내는 본인 전용 API로 분기됩니다. 단위
    시험과 E2E가 추가됐습니다.
  • TP4106-02 고침 — #arview에 scroll이 적용됐습니다. 낮은 창 E2E가 휠로 마지막 행에 도달하고 확인 처리가 성공하는지 검사
    합니다.
  • TP4106-03 일부 고침 — 커서 이어 읽기와 UUID 상세 조회는 추가됐습니다. 실제 알림의 요청 번호 링크와 상세 로딩 중 동작
    은 R01·R02에 남았습니다.
  • TP4106-04 일부 고침 — 145의 클릭·Enter, 152~154의 결과 알림, 153의 감사 기록이 추가됐습니다. 147·151·156은 아래와 같
    습니다.
  • TP4106-05 일부 고침 — 재조회 오류가 반환되면 처리를 중단합니다. 새로 추가된 [더 보기]와 재조회가 겹치는 경로는 R03에
    남았습니다.
  • TP4106-06 고침 — 담당 시스템과 모델 확정 최종 승인 대상은 조회된 시스템 이름을 표시하고, 이름을 찾지 못하면 코드를 표
    시합니다.
  (1) 151 — 등록 API로 만든 다른 Admin에 대해 목록 제외·상세 404·화면 행 없음이 검사됩니다. 현재 추적 행이 요구하는 ‘기관
  담당자가 확인합니다’는 E2E에서 단언되지 않으므로 G6 판정까지 부분 충족입니다.
  (2) 147 expired — 실제 API로 요청을 만든 뒤 목록 응답의 해당 행만 서버 DTO와 같은 expired 형태로 바꿉니다. 배지·안내·버
  튼의 화면 계약을 검증합니다. 서버의 만료 판정은 별도 API 통합 시험 범위입니다.
  (3) 156 — 신청자가 아닌 계정의 취소 API 거절(403/404)·대기 상태 유지·취소 버튼 없음이 검사됩니다. 확인 권한이 없는 계정
  의 문구도 검사하지만, 확인 POST 미전송은 R04에 남았습니다.
                                                 ↓ Back to bottom · esc
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-111 · 오케스트레이션 작업 확인
  enter/esc latest · ? shortcuts
• [TP4106-R01] 높음 · apps/web/src/pages/approvals/ConfirmBox.tsx:108
  실패 상황 — 첫 페이지 밖의 AR-… 알림 링크는 UUID 전용 API에서 404를 받아 첫 요청을 엽니다.
  고칠 방향 — 기존 알림의 요청 번호로도 대상을 찾고, 실제 알림 URL로 검증합니다.
  [TP4106-R02] 높음 · apps/web/src/pages/approvals/ConfirmBox.tsx:203
  실패 상황 — 링크 대상의 상세 조회 중 첫 요청과 처리 버튼이 표시돼, 확인을 누르면 첫 요청이 처리될 수 있습니다.
  고칠 방향 — 조회 중에는 처리 버튼을 숨기고, 대상이 없거나 열람할 수 없음이 확인된 뒤 첫 요청을 표시합니다.
  [TP4106-R03] 높음 · apps/web/src/pages/approvals/ConfirmBox.tsx:338
  실패 상황 — 처리 직전 [더 보기]가 목록 재조회를 취소하면, 갱신되지 않은 행으로 처리 요청을 보낼 수 있습니다.
  고칠 방향 — 처리 중에는 페이지 조회가 재조회를 대체하지 못하게 하고, 두 동작이 겹치는 경우를 검증합니다.
  [TP4106-R04] 중간(후속) · e2e/behaviors/p4-106-approvals-confirm.spec.ts:349
  실패 상황 — 확인 POST가 전송된 뒤 서버에서 거절돼도 대기 상태 유지 단언은 통과합니다.
  고칠 방향 — 브라우저 요청 기록에서 해당 확인 POST가 발생하지 않았음을 단언합니다.
  끝
  Worked for 12s • 2:44 PM
• c8419602 수정 1 재리뷰를 마쳤습니다. 치명 0 · 높음 3 · 중간 1 · 낮음 0입니다. R01~R03은 수정이 필요하고, R04는 후속 항
  목입니다. git diff --check는 통과했고, 단위 시험과 E2E는 이번 리뷰에서 재실행하지 않았습니다.
  └ Tip: Use /statusline to configure which items appear in the area below the composer.
  Worked for 5s • 2:44 PM
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-111 · 오케스트레이션 작업 확인
```

판정(조정자): R01 높음(03 일부 — AR-번호 알림 링크) · R02 · R03 높음(수정 1 회귀) → 수정 2(medium, [D-142](../decisions/D-142-p4-106-request-number.md)). R04 중간 · 151 문구 → 수정 2에서 같이, 못 하면 F-1396 · F-1397. (1) ~ (3) 판정: 151 부분 충족(문구 E2E — F-1397), 147 page.route 화면 계약 + 서버 만료는 통합 몫 수용, 156 API 거절 단언 수용.

## 재리뷰 2 (gpt-6.2-sol · medium, 커밋 07a460fe)
```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  07a460fe 재리뷰 결과입니다. R02는 추가 수정이 필요합니다.
  • R01 고침. 실제 알림의 AR-… 번호로 상세를 조회합니다. GET 가드와 서비스 권한 재검사를 그대로 거쳐 조회 권한이 없으면
    403, 열람 범위 밖이거나 요청이 없으면 404를 반환합니다. OpenAPI와 생성 클라이언트도 갱신됐습니다.
  • R02 일부 고침. 일반적인 상세 조회 대기와 실패 중에는 처리 버튼을 숨깁니다. 목록의 다음 페이지 조회가 실패하면 첫 요청
    이 다시 표시됩니다.
  • R03 고침. 처리 직전 재조회부터 처리 종료까지 [더 보기]가 비활성화됩니다. 재조회 중 다른 담당자가 먼저 처리하면 POST를
    보내지 않는 단언이 추가됐습니다.
  • R04 고침. 브라우저 요청 기록에서 처리 POST가 없음을 단언합니다.
  [TP4106-R02] 높음 · apps/web/src/pages/approvals/ConfirmBox.tsx:208
  알림 대상의 상세 GET이 지연된 동안 [더 보기]가 실패하면, 목록 캐시는 남아 있지만 q.isSuccess가 꺼집니다. 이때 상세 조회
  대기 표시가 사라져 첫 요청의 처리 버튼이 나타납니다. T-P4-106-fix2.md:10과 BH-approvals-145에 맞춰, 목록 조회 상태와 별
  개로 링크 대상이 확인될 때까지 첫 요청의 처리를 막아야 합니다.
  [TP4106-R05] 중간(후속) · e2e/behaviors/p4-106-approvals-confirm.spec.ts:467
  새 E2E가 Ar 타입에 선언되지 않은 x.title을 읽어 타입 검사에서 TS2339가 발생합니다. 목록 응답 타입에 title을 선언하고 제
  목 단언을 유지하면 됩니다.
  임시 검증. F-1397의 ‘기관 담당자가 확인합니다’ 문구는 단위 시험만 유지됩니다. 서버가 해당 계정에 대기 요청을 숨기므로
  문구 E2E는 G6 후속입니다.
  검증. 확인 요청 단위 시험 28개 통과, git diff --check 통과. API 통합 시험과 브라우저 E2E는 미실행입니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-111 · Retrieve Orca task brief
```

## 재리뷰 3 (gpt-6.2-sol · high, 커밋 616250d7) — 통과
```
• 치명 0 · 높음 0 · 중간 1 · 낮음 0
  • R02 고침 · apps/web/src/pages/approvals/ConfirmBox.tsx:213 · 다음 페이지 조회가 실패해도 링크 대상 상세 조회의 대
    기·오류 상태가 유지되고 처리 버튼은 숨겨집니다. 404가 확인되거나 ar= 없이 열면 첫 요청을 표시하고, 링크 대상이 첫
    페이지에 있으면 해당 요청을 표시합니다.
  • R05 고침 · e2e/behaviors/p4-106-approvals-confirm.spec.ts:26 · Ar.title을 선언했고 기존 제목 단언을 유지했습니다.
    대상 파일의 TypeScript 진단은 0건입니다.
  • [TP4106-R06] 중간(후속) · e2e/behaviors/p4-106-approvals-confirm.spec.ts:470 · R01 E2E의 라우트 정리 경합입니다.
    unroute()가 진행 중인 요청을 먼저 통과시키면 뒤늦은 fulfill()에서 Route is already handled가 발생할 수 있습니다.
    unrouteAll({ behavior: 'wait' })로 실행 중인 핸들러가 끝날 때까지 기다리도록 수정하면 됩니다.
  확인 요청 단위 시험 32개와 git diff --check가 통과했습니다. 이번 변경에서 기존 단언의 약화는 확인되지 않았습니다.
  E2E는 재실행하지 않았습니다.
  GPT-6.2-Sol high · ~\orca\workspaces\DBModeler\t-p3-111 · Get Orca task brief
```
