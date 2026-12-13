# T-P4-107 리뷰


## 리뷰 1 (gpt-6.2-sol · medium, 커밋 bf7e278f)
```
• 치명 0 · 높음 5 · 중간 2 · 낮음 0
  [TP4107-01] 높음 · apps/web/src/pages/home/todo.ts:74
  오래전에 신청한 문서가 오늘 최종 승인 단계에 들어와도 신청일부터 세므로 즉시 기한 넘김으로 표시됩니다. 같은 문서가 서버
  집계에서는 정상으로 집계되어 홈의 긴급 배너, 내 결재, 결재 흐름이 서로 다른 값을 보일 수 있습니다. 목업과 서버가 쓰는
  현재 단계 진입일을 기준으로 머문 일수와 SLA를 계산해야 합니다. 근거는 docs/ux/mockups/assets/app.js:2705, packages/
  rules/src/appr-stats.ts:77, BH-home-004·010·039·045입니다.
  [TP4107-02] 높음 · apps/web/src/pages/home/HomePage.tsx:214
  서버의 oldest는 최대 4건입니다. 이를 그대로 사용해 ‘오래 머무는 결재’에 다섯 번째 문서를 표시할 수 없고, Admin의 ‘내 결
  재 · 기한 넘김’ 머리 건수와 ‘나머지 N건’도 누락됩니다. 예를 들어 볼 수 있는 기한 초과 문서가 6건이고 내 차례가 0건이면,
  머리에 4건을 표시하고 나머지 링크가 나오지 않습니다. 열람 범위를 유지하면서 화면용 상위 5건과 전체 건수를 각각 계산해야
  합니다. 근거는 packages/rules/src/appr-stats.ts:133, docs/ux/mockups/home.html:201, BH-home-043·045·046입니다.
  [TP4107-03] 높음 · apps/web/src/pages/home/todo.ts:72
  이 커밋에서 기관 담당자나 Admin이 홈의 [확인 요청]을 누르면 결재함의 ‘내 신청’으로 열립니다. 결재함이 box=confirm을
  mine으로 처리하고, E2E는 링크 주소까지만 확인합니다. 확인 요청 탭을 구현하는 T-P4-106과 통합한 뒤, 링크를 눌러 실제 요
  청이 보이는지 검증해야 합니다. 근거는 apps/web/src/pages/approvals/apprRules.ts:96, e2e/behaviors/p4-107-
  home.spec.ts:89, BH-home-009·015입니다.
  [TP4107-04] 높음 · e2e/behaviors/p4-107-home.spec.ts:100
  현재 계약으로 확인할 수 있는 내 차례 SLA 초과·긴급 배너(BH-home-004), Admin 기한 초과(BH-home-006·017), 결재 흐름과 병
  목(BH-home-038·039), 오래 머무는 결재(BH-home-043)의 브라우저 단언이 빠져 있습니다. BH-home-004는 파일 머리 주석에만 있
  고, BH-home-008은 감리 안내 시험에서 접힌 상태와 펼친 상태를 모두 허용하므로 0건 접기 회귀를 잡지 못합니다. 각 상태를
  만드는 데이터로 화면의 건수·문구·접힘을 직접 단언해야 합니다. 근거는 docs/impl/specs/T-P4-107.md:17과 docs/impl/03-
  test-plan.md §1 T7입니다.
  [TP4107-05] 높음 · e2e/states/mockup-states.spec.ts:51
  T-P4-107에 배정된 홈 목업 상태 MS-home-1·2·3이 모두 fixme 상태입니다. 겸임 DA, 모델러, 기관 담당자 상태 시험을 활성화해
  해당 계정에서 통과를 확인해야 합니다. 근거는 docs/impl/p4-task-list.md:70과 docs/impl/03-test-plan.md:26입니다.
  [TP4107-06] 중간 · apps/web/src/pages/home/HomePage.tsx:232
  Admin의 ‘기관 담당자 확인 대기 · 내 신청’은 내가 신청했거나 대상이 된 최근 50건에서만 셉니다. 아직 대기 중인 내 요청이
  그 뒤로 밀리면 건수가 줄거나 행이 사라집니다. 이미 페이지를 끝까지 읽는 대기 요청 목록에서 내 신청을 걸러 세면 됩니다.
  근거는 apps/api/src/org/admin-requests.service.ts:270과 BH-home-015입니다.
  [TP4107-07] 중간 · apps/web/src/pages/home/HomePage.tsx:261
  Admin의 집계 조회가 실패하고 내 차례가 0건이면 ‘내 차례 결재와 기한 넘긴 결재가 없습니다’가 표시됩니다. 집계 실패 여부
  를 해당 섹션에도 전달해, 읽은 내 차례 결과는 유지하고 기한 넘긴 결재를 읽지 못했다는 안내를 표시해야 합니다. 근거는
  apps/web/src/pages/home/HomePage.tsx:214와 리뷰 지시서의 조회 실패 표시 기준입니다.
  bf7e278f를 정적으로 검토했습니다. 결재 흐름과 집계 모두 서버의 문서 열람 범위를 적용합니다. F-1364는 기관 정보 저장과
  상단 바가 같은 쿼리 키를 사용합니다. 변경된 기존 시험 세 개의 단언을 대조했고, 새 E2E는 업무 데이터를 API로 생성하는 것
  을 확인했습니다. 시험은 실행하지 않았으며, 제출 보고서 원문이 제공되지 않아 누락 행 보고의 정확성은 확인하지 못했습니
  다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-102 · Get task from Orca
```

판정(조정자): 높음 01 ~ 05 → 수정 1(medium). 01 · 02는 [D-139](../decisions/D-139-p4-107-fix1.md)(rules 결재 집계 한 곳 · 목록 계약 stepAt 칸 허락). 중간 06 · 07 → F-1391 · F-1392.

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 282d0a17)
```
• 치명 0 · 높음 3 · 중간 1 · 낮음 0
  기존 지적 01~07
  • 01 해결 — 목록·상세의 stepAt과 서버 집계가 같은 단계 진입 시각 계산을 사용합니다. 홈의 머문 일과 기한 판정도 stepAt을
    우선합니다.
  • 02 일부 해결 — 기관 전체 기한 초과 6건에서 머리 6건·목록 5건·나머지 1건을 표시합니다. 나머지 링크와 중복 집계에 문제
    가 남았습니다.
  • 03 병합 후 확인 — 기관 담당자와 Admin 모두 링크를 눌러 확인 요청 탭과 실제 요청 행을 검사하는 E2E가 추가됐습니다. 지
    시서대로 T-P4-106 병합 후 main에서 실행 확인이 필요합니다.
  • 04 일부 해결 — BH-home-004·008·038·039의 화면 단언이 추가됐습니다. BH-home-043은 단계 표시 단언이 빠졌습니다. BH-
    home-006·017의 양수 조건은 현재 API로 경과 시간을 만들 수 없으므로 Vitest에서 확인하고 E2E에서 0건을 확인하는 분담이
    타당합니다.
  • 05 해결 — MS-home-1·2·3의 fixme가 해제됐고 생성기의 활성 상태 수가 58건에서 61건으로 갱신됐습니다.
  • 06 해결 — Admin의 내 신청 대기를 최근 50건 목록 대신 페이지 끝까지 읽는 대기 목록에서 셉니다.
  • 07 해결 — 집계 실패 시 읽어 온 내 차례 결재를 표시하면서 기관 전체 기한 초과를 불러오지 못했다는 안내를 표시합니다.
  지적
  • [TP4107-R01] 높음 · apps/web/src/pages/home/HomePage.tsx:302
    내 차례 0건·기관 전체 기한 초과 6건이면 ‘나머지 1건 결재함에서 보기’가 새로 나타나지만, 링크는 내 차례만 조회하는
    box=queue를 엽니다. BH-home-046에서 링크가 약속한 문서를 확인할 수 있도록 기관 전체 문서가 나머지에 포함된 경우 해당
    문서를 볼 수 있는 결재함으로 연결하고 실제 이동 결과를 단언해야 합니다.
  • [TP4107-R02] 높음 · e2e/behaviors/notify.spec.ts:453
    oldest의 응답 상한을 5건으로 늘리고 결재함 집계 화면은 사양대로 4건을 유지했습니다. 기존 E2E는 여전히 화면 행 수가 응
    답 전체 길이와 같아야 한다고 단언하므로, 진행 중 문서가 5건 이상 쌓이는 전체 파일 실행에서 실패합니다. BH-approvals-
    139에 맞춰 응답의 앞 4건이 화면에 표시되는지 검증해야 합니다.
  • [TP4107-R03] 높음 · e2e/behaviors/p4-107-home.spec.ts:190
    TP4107-04의 잔여 지적입니다. BH-home-043 시험은 문서 번호·일수·태그 없음만 확인합니다. 단계 칸이 모두 비어도 통과하므
    로, API로 만든 문서의 단계 이름을 각 행에서 단언해야 합니다.
  • [TP4107-R04] 중간 · apps/web/src/pages/home/todo.ts:179
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-102 · Fetch Orca task brief
• [TP4107-R04] apps/web/src/pages/home/todo.ts:179 · 기관 집계는 한국 시간, 내 차례는 브라우저 현지 날짜로 기한 초과를 계
  산합니다. 같은 문서를 서버가 3일, 브라우저가 2일로 계산하면 목록에는 한 번만 표시되지만 전체 건수에서 중복이 빠지지 않
  아 ‘나머지 1건’이 잘못 표시됩니다. 양쪽의 기한 판정 기준을 맞추고 자정 경계에서 나머지 건수가 정확한지 검증합니다.
  끝
  Worked for 8s • 3:18 PM
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-102 · Fetch Orca task brief

[exited with code 0]
```

## 재리뷰 2 (gpt-6.2-sol · medium, 커밋 37282c4c)
```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  • R01 고침 — 기관 전체 문서가 남으면 box=all로 이동합니다. 목록 API는 기존 문서 열람 범위를 적용합니다. E2E 코드는
    실제 링크를 누르고 홈에서 빠진 문서가 목록에 표시되는지 단언합니다. 집계 응답의 기한 판정만 시험에서 바꾸며,
    Playwright 경로 패턴이 ?period=all 요청과 일치함을 확인했습니다.
  • R02 고침 — 집계 화면의 행 수를 min(4, 응답 길이)로 확인하고, 앞 4건의 문서 번호를 순서대로 단언합니다. 단독 실행
    시 시험 데이터에 관한 후속 지적이 있습니다.
  • R03 고침 — 오래 머무는 결재 상위 5건의 각 단계 칸을 API 문서의 현재 단계 이름과 대조합니다.
  • R04 일부 고침 — 결재 머문 일수와 집계가 같은 KST 날짜 경계를 사용합니다. 공용 날짜 변경으로 아래 회귀가 생깁니다.
  [TP4107-R05] 높음 · apps/web/src/App.tsx:46
  공용 useToday() 기본값을 KST로 바꾸면서 결재 외 화면의 계정 만료 판정도 달라졌습니다. 브라우저와 서버가 모두 UTC이고
  사용 기한이 12월 13일인 계정은 12월 13일 15:30 UTC에 서버 세션이 유효하지만, 웹은 이미 12월 14일로 판단해 사전 진입
  을 403 화면으로 돌립니다. apps/api/src/auth/session.service.ts:76은 서버 시간대의 날짜를 사용하고, apps/web/src/
  session/RequirePerm.tsx:14는 변경된 공용 날짜로 판정합니다. KST 날짜는 결재 일수와 SLA 계산에 한정하고 공용 기본값은
  복원해야 합니다.
  [TP4107-R06] 중간 · 후속 · e2e/behaviors/notify.spec.ts:439
  BH-approvals-139가 직접 만드는 진행 중 문서는 1건입니다. 단독 실행에서 집계 응답이 4건 이하라면 화면이 응답을 전부
  표시해도 새 단언을 통과합니다. 시험 안에서 진행 중 문서 5건을 확보하고 집계가 5건을 반환하는지 확인하면, 화면이 다섯
  번째 문서를 표시하는 회귀를 잡을 수 있습니다. 근거는 docs/impl/trace/behaviors/approvals.json:1876입니다.
  282d0a17..37282c4c를 정적으로 검토했습니다. git diff --check는 통과했고, 줄 끝 공백을 무시해도 변경 통계는 같았습니
  다. diff에서 깨진 문구나 줄바꿈 일괄 변경은 발견하지 않았으며, sed 사용 여부는 diff로 확인할 수 없습니다. Vitest와
  E2E는 실행하지 않았습니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-102 · Get task from Orca
```

## 재리뷰 3 (gpt-6.2-sol · high, 커밋 569edb9b) — 통과
```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
  • R05 고침 — UTC 15:30에도 사용 기한 당일인 계정이 사전에 진입하는 경계 시험이 통과했습니다. apps/web/test/today-
    split.test.ts:40
  • R06 고침 — 시험이 API로 진행 중 문서 5건을 만들고, 집계 응답 5건과 화면에 표시되는 앞 4건의 순서, 다섯 번째 문서의 미
    표시를 단언합니다. e2e/behaviors/notify.spec.ts:438
  • ① 공용 useToday() 기본값이 localToday()로 복원되어 계정 사용 기한과 사업 기간은 수정 2 이전처럼 브라우저 날짜로 판정
    합니다. apps/web/src/App.tsx:47
  • ② useApprToday()는 홈·결재함·상단 바의 결재 대기 일수, 정렬, 기한 계산에만 쓰입니다. 권한 판정은 공용 날짜를 사용합니
    다.
  D-094 §6 기준으로 단언 약화는 확인되지 않았습니다. git diff --check와 관련 Vitest 106건이 통과했습니다. Vitest는 기본
  forks 실행이 권한 오류로 막혀 UTC 환경의 threads 모드로 재실행했습니다. E2E는 정적으로 검토했습니다.
  GPT-6.2-Sol high · ~\orca\workspaces\DBModeler\t-p3-102 · Run Orca task brief
```
