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
