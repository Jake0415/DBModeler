# T-P4-003 리뷰

## 리뷰 1 — c8e64643 외 5커밋 · gpt-6.2-sol medium

(첫 줄 · 01은 화면 기록에서 밀려 리뷰어에게 다시 적게 함)

```
• 치명 0 · 높음 4 · 중간 3 · 낮음 0
  [TP4003-01] 높음 · 현재 판 파일을 거부한 뒤 이전 파일을 신청할 수 있음
  새 판 비교가 준비된 상태에서 현재 판 파일을 고르면, 1단계는 방금 거부한 파일명을 표시하지만 2·3단계는 이전 파일의 비교
  결과와 신청 버튼을 계속 사용합니다. BH-std-common-028은 이 상태에서 항목 선택과 신청을 막도록 명시합니다. 실패한 파일을
  표시하는 동안 이전 비교의 선택·신청을 잠그고, 준비된 비교가 있는 상태에서 현재 판 파일을 다시 고르는 시험을 추가하세요.
  useNewEdition.ts:261 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/std-common/
  useNewEdition.ts:261) · std-common.json:393 
  [TP4003-02] 높음 · 용어 마법사의 [바구니에 담기]에 계정 변경 확인이 빠짐
  다른 탭에서 계정을 바꾼 뒤 ④에서 [바구니에 담기]를 누르면 기존 계정의 바구니에 저장하고 성공 알림을 띄웁니다. 목업은 이
  버튼에도 다른 처리 버튼과 같은 계정 변경 가드를 적용합니다. 바구니를 갱신하기 전에 계정을 확인하고, 변경됐다면 [새로고
  침] 알림만 표시하세요. TermWizardPage.tsx:673 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/
  term-wizard/TermWizardPage.tsx:673) · term-wizard.html:715 
  [TP4003-03] 높음 · 검증 폴링 변경으로 F-1279의 합격 조건을 보장할 수 없음
  서버가 검증 중간값을 한 번만 기록하면 250ms마다 읽어도 새 중간값은 생기지 않습니다. 추가된 시험은 요청마다 시간에 비례
  해 진행률을 만들어, 실제 서버에서 관측된 0 → 40 → 100 경로를 검증하지 못합니다. 서버의 기록 시점과 화면의 조회 시점을
  함께 확인하고, 실제 3만 행 T11 시험에서 서로 다른 중간값 두 개 이상을 확인하세요. ExcelImportPage.tsx:575 (/C:/Users/
  ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/excel-import/ExcelImportPage.tsx:575) · p4-003-excel-
  import.test.ts:182  ·
  dict-batch-perf.spec.ts:453 
  [TP4003-04] 높음 · 가져오기 안내가 현재 시스템의 편집 권한을 확인하지 않음
  BH-excel-import-139는 현재 시스템의 model.edit 권한을 요구합니다. entryBanner에는 시스템 대상 없이 계산한 역할 판정만
  전달하므로, 다른 시스템만 담당하는 모델러에게도 안내와 링크가 보입니다. 현재 시스템을 대상으로 판정하고, 담당 밖 모델러
  의 배너에서도 안내가 숨는지 확인하세요. 새 E2E의 DA 사례는 역할 부재만 확인합니다. ExcelImportPage.tsx:1144 (/C:/Users/
  ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/excel-import/ExcelImportPage.tsx:1144) · excel-
  import.json:1391 
  [TP4003-05] 중간 · 계정 확인을 기다리는 동안 중복 처리를 시작할 수 있음
  후보 등록·바로 신청·모델 반영은 busy를 확인한 뒤 /auth/me 응답을 기다리고 나서야 busy를 설정합니다. 응답이 늦을 때 연달
  아 누르면 두 호출 모두 후속 처리로 진행할 수 있습니다. 계정 조회 전에 실행을 잠그고, 조회가 실패하거나 계정이 바뀐 경우
  에도 잠금을 해제하세요. TermWizardPage.tsx:684 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/
  term-wizard/TermWizardPage.tsx:684)
  [TP4003-06] 중간 · 기준본이 없을 때 내려받기 안내가 빠짐
  GET /dict-baselines/latest의 204는 계약상 ‘편집용 파일을 먼저 내려받으세요’ 안내에 해당합니다. 현재 화면은 204와 조회
  실패에 같은 숨김 열 설명을 표시하며, 단위 시험도 이 동작을 기대합니다. 204 응답에 계약 문구를 적용하고 시험에서 확인하
  세요. ExcelImportPage.tsx:253 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/excel-import/
  ExcelImportPage.tsx:253) · dict-batch.openapi.json:3467 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/packages/api-
  client/contract/fragments/dict-batch.openapi.json:3467)
  [TP4003-07] 중간 · 막힌 항목이 10,000건을 넘으면 머리 체크가 계속 일부 선택으로 남음
  서버는 전체 선택 요청에서 막힌 항목을 제외합니다. 화면은 고르지 않은 항목을 최대 50쪽까지만 확인하므로, 10,001건이 모두
  막힌 항목이고 나머지가 모두 선택돼 있어도 미선택 항목이 남았다고 판정합니다. 허용 범위는 100,000행입니다. 현재 필터에서
  고를 수 있는 미선택 항목의 존재 여부로 머리 체크를 계산하세요. useNewEdition.ts:146 (/C:/Users/ysh/orca/workspaces/
  DBModeler/t-p3-101/apps/web/src/pages/std-common/useNewEdition.ts:146) · common-edition.ts:41 (/C:/Users/ysh/orca/
  workspaces/DBModeler/t-p3-101/packages/domain/src/common-edition.ts:41)
  BH-std-common-028의 재선택 허용과 BH-dictionary-018의 한 종류 빈 양식 기대값은 각각 정정된 목업에 근거가 있습니다. 공통
  표준의 match=list·org·part 요청은 계약과 일치합니다. 이 브랜치의 서버는 match=list에 400을 반환하므로 실제 검색·필터 동
  작은 T-P4-002 병합 뒤 확인이 필요합니다. 지정된 6개 커밋을 정적 리뷰했으며 시험은 실행하지 않았습니다.
```

- 01 ~ 04 높음 → 수정 1([지시서](../specs/T-P4-003-fix1.md)). 05 · 06 · 07 중간 → F-1326 ~ 1328(수정 1에서 함께 고치면 닫음). 리뷰어 확인: 028 재선택 허용 · 018 한 종류 빈 양식은 정정된 목업 근거 있음, match=list · org · part 요청은 계약과 맞음(이 브랜치 서버는 400 — 002 병합 뒤 확인).
