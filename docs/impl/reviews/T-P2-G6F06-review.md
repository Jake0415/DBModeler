치명 2 · 높음 6 · 중간 2 · 낮음 1

[TPG6F06-01] 치명 · [importRules.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/import-excel/importRules.ts:285)  
첫 점 앞의 이름이 같으면 서로 다른 엔터티도 한 행으로 묶입니다. `고객`과 `고객.이력`, 또는 표시 이름이 같은 엔터티 중 하나만 지우려 해도 해당 행의 편집 항목 ID가 모두 `alsoRemove`로 전송됩니다. 목업은 엔터티 ID별로 선택하므로, 안정 ID로 묶고 선택한 엔터티에 속하는 항목만 보내야 합니다. [Done.tsx 113줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/import-excel/Done.tsx:113) · [목업 734줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/docs/ux/mockups/import-excel.html:734)

[TPG6F06-02] 치명 · [Done.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/import-excel/Done.tsx:78)  
이미 체크한 항목을 해제한 직후 재계산 응답 전에 [취소 확인]을 누르면 이전 `armed.also`로 삭제가 실행됩니다. 두 항목을 빠르게 고르는 경우에도 각 요청이 같은 이전 선택을 기준으로 계산합니다. 선택이 바뀌는 즉시 실행을 막고 최신 계획이 도착한 뒤 다시 확인받아야 합니다. [실행 분기 58줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/import-excel/Done.tsx:58) · [목업 743줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/docs/ux/mockups/import-excel.html:743)

[TPG6F06-03] 높음 · [ImportExcelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/import-excel/ImportExcelPage.tsx:724)  
요청 시스템이 실제로 열린 영역의 시스템과 다를 때도 편집 권한자에게 이력의 [가져오기 취소]가 열립니다. “이 주소로는 아무 곳에도 쓰지 않습니다” 안내가 떠 있는 상태에서 실제 취소가 가능합니다. 이력의 쓰기 동작에도 `REQ_SYS` 판정을 적용해야 합니다. [목업 137줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/docs/ux/mockups/import-excel.html:137)

[TPG6F06-04] 높음 · [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/standardize/StandardizePage.tsx:172)  
열어 둔 영역이 결재선 밖 사용자에게 열람 제한 상태로 바뀌면 목록 조회만 중단됩니다. 같은 버전의 캐시 행과 칩은 남고, 표는 행을 먼저 그리므로 제한 안내와 함께 기존 내용이 표시됩니다. 열람 판정 대기 중과 제한 상태에는 캐시 행·집계도 가려야 합니다. 신규 진입만 검사하는 BH-standardize-062 시험에 상태 전환을 추가해야 합니다. [캐시 사용 196줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/standardize/StandardizePage.tsx:196) · [목업 145줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/docs/ux/mockups/standardize.html:145)

[TPG6F06-05] 높음 · [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/standardize/StandardizePage.tsx:657)  
`authGetMe` 응답을 기다리는 동안 [적용]을 두 번 누르면 두 호출 모두 `busy` 검사를 통과해 신청·적용 흐름을 시작합니다. 첫 비동기 호출 전에 중복 진입을 막고, 인증 응답을 지연한 시험에서 쓰기 흐름이 한 번만 시작되는지 단언해야 합니다. [버튼 가드](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/standardize/StdDialogs.tsx:194) · [목업 434줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/docs/ux/mockups/standardize.html:434)

[TPG6F06-06] 높음 · [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/standardize/StandardizePage.tsx:465)  
다른 사용자의 확정 신청으로 재미리보기가 404를 받고 영역 재조회에서 `review`를 확인해도, 결재선 밖 사용자에게는 문서 번호가 `null`이라 잠금 처리가 빠집니다. 창과 편집 상태가 남아 다시 적용할 수 있습니다. 버전 상태로 창을 닫고 조회 전용으로 전환하며, 문서 번호는 열람 가능한 경우에만 넣어야 합니다. [잠금 문구 265줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/standardize/rules.ts:265) · [버전 API 132줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/api/src/model-versions/model-versions.service.ts:132) · [목업 437줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/docs/ux/mockups/standardize.html:437)

[TPG6F06-07] 높음 · [ImportExcelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/import-excel/ImportExcelPage.tsx:398)  
읽는 중 ①로 돌아가면 백그라운드에서 미리보기만 저장합니다. 같은 파일·위치로 다시 진행하면 `fresh` 분기로 기본 참조 저장을 건너뛰고 처음 ③에 들어가므로, 참조가 해제된 채 가져올 수 있습니다. ③ 진입 경로 모두에서 기본값을 한 번만 적용하고, 이후 사용자 선택을 유지하는지 확인해야 합니다. BH-import-excel-011 시험은 제목에 있는 ③ 재진입을 실행하지 않습니다. [시험 71줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/test/import-excel-g6f06.test.ts:71) · [목업 393줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/docs/ux/mockups/import-excel.html:393)

[TPG6F06-08] 높음 · [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/standardize/StandardizePage.tsx:99)  
영역 없는 `/standardize`는 첫 담당 시스템만 조회하고, 영역이 비면 404로 끝납니다. 다른 담당 시스템에 편집 가능한 영역이 있어도 도달하지 못합니다. 같은 시스템에서도 첫 활성 영역이 결재 중이면 뒤의 작업 영역을 건너뜁니다. 편집 가능한 영역을 우선 탐색하고, 중지 영역만 있는 목록과 403을 빈 목록과 구분해야 합니다. 기존 SC-34의 명시적 403 단언은 유지됐지만 이 기본 진입 경로는 시험하지 않습니다. [R-18](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/docs/ux/29-rbac-r2.md:60) · [시험 423줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/test/standardize/page.test.ts:423)

[TPG6F06-09] 중간 · [ImportExcelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/import-excel/ImportExcelPage.tsx:82)  
유효한 영역으로 열렸어도 요청 시스템 조회가 404면 `CatalogFail`이 먼저 반환되어, 목업의 ‘없는 시스템’ 안내와 [지금 시스템으로 가져오기]가 나오지 않습니다. 403 우선 처리는 유지하고, 404로 판정된 요청 시스템의 안내 경로를 연결해야 합니다. TP2407f 시험은 URL 변경과 안내 제거를 확인하지만, 전환 뒤 파일을 골라 ②로 진행하는 기존 단언은 빠졌습니다. [목업 139줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/docs/ux/mockups/import-excel.html:139) · [시험 770줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/test/import-excel-page.test.ts:770)

[TPG6F06-10] 중간 · [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/standardize/StandardizePage.tsx:732)  
`not_allowed`만으로 ‘진행 중인 신청과 겹침’을 단정합니다. 창을 연 뒤 같은 용어가 사전에 등록돼 `apply_term`만 가능해져도 동일한 코드가 반환되어 잘못된 이유를 알립니다. 실제 중복이 확인된 경우에만 겹침 문구를 쓰고, 나머지는 적용 조건이 바뀌었다고 안내해야 합니다. [처리 규칙 83줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/packages/rules/src/std-align.ts:83) · [목업 456줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/docs/ux/mockups/standardize.html:456)

[TPG6F06-11] 낮음 · [rules.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/apps/web/src/pages/standardize/rules.ts:226)  
열람 제한 띠의 `v1은`과 두 시험의 기대값이 목업의 `v1는`과 다릅니다. 목업 공통 `josa`는 숫자 끝에 `는`을 붙이므로 화면과 시험 기대값을 함께 맞춰야 합니다. [목업 147줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/docs/ux/mockups/standardize.html:147) · [공통 josa 118줄](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f06/docs/ux/mockups/assets/app.js:118)

결과 `failed`. `a3bef17f..881eac03` 정적 리뷰 기준이며 시험은 실행하지 않았습니다.