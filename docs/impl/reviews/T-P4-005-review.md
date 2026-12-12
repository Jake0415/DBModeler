# T-P4-005 리뷰

## 리뷰 1 — 8fd670f9 · gpt-6.2-sol medium

(첫 줄 '치명 · 높음 …'은 터미널 보존 범위 밖으로 밀려 잃음 — 지적 원문은 아래 그대로)

```
[TP4005-01] 높음 · 작업본에서 미리보기 3종을 볼 수 없습니다. 작업본을 고르면 용어 사용 현황·모델 검토·변경 이력 모두
  “작업본은 컬럼 미리보기가 없습니다”를 표시합니다. 안내가 가리키는 [만들기]도 작업본에서는 비활성입니다. BH-outputs-
  014와 목업 outputs.html:161–178에 맞춰 작업본 자료로 세 카드를 계산하고, 변경 이력은 앞선 확정본과 비교해야 합니다.
  OutputsPage.tsx:286 (apps/web/src/pages/outputs/OutputsPage.tsx:286)
  [TP4005-02] 높음 · 변경 이력 미리보기가 확인해야 할 변경을 누락합니다. 관계의 이름이나 삭제 동작을 바꾸면 미리보기에
  는 관계 변경만 나오고 이전·이후 값이 빠집니다. 개인정보 직접 지정만 바꾸면 미리보기는 0건이지만 파일에는 변경 행이
  생깁니다. 선택한 테이블 범위도 미리보기에는 적용되지 않아, 범위 밖 변경만 있어도 미리보기 건수가 올라갑니다. BH-
  outputs-014와 목업 assets/app.js:1747–1755에 맞춰 관계의 이전·이후 값을 표시하고, 파일과 같은 범위 및 변경 판정으로
  건수를 계산해야 합니다. previewRows.ts:88 (apps/web/src/pages/outputs/previewRows.ts:88), OutputsPage.tsx:771 (apps/
  web/src/pages/outputs/OutputsPage.tsx:771), generators.ts:157 (apps/worker/src/outputs/generators.ts:157)
  [TP4005-03] 높음 · 회수된 제출 사본의 ERD는 여전히 작업본으로 표시됩니다. 회수된 사본을 주소로 열고 ERD 카드를 고르
  면 머리는 작업 중 배치, 표제란은 작업 중 — 초안이 됩니다. ERD의 별도 렌더링 경로가 회수·반려 상태를 작업본 분기로 보
  냅니다. F-1268과 목업 ddl.html:132,148에 맞춰 ERD 머리와 표제란에도 제출 사본의 버전·문서·상태를 표시해야 합니다.
  outputsRules.ts:256 (apps/web/src/pages/outputs/outputsRules.ts:256)
  [TP4005-04] 높음 · 새 시험 두 건의 추적 태그가 실제 단언과 다릅니다. BH-outputs-031 시험은 이미 회수된 사본을 열어
  머리와 안내를 확인합니다. 해당 행은 화면을 연 뒤 상태가 바뀌고 [만들기]를 눌렀을 때의 거절·재조회·토스트를 요구합니
  다. BH-outputs-020 시험도 [만들기]를 누르지 않아 기준 버전을 고르세요 토스트와 POST 미전송을 단언하지 않습니다. D-
  094 §6에 따라 각각의 행 동작을 단언하거나, 현재 시험에 해당하는 F-1268·F-1270 태그만 남겨야 합니다. outputs-p4-005-
  page.test.ts:172 (apps/web/test/outputs-p4-005-page.test.ts:172), outputs-p4-005-page.test.ts:190 (apps/web/test/
  outputs-p4-005-page.test.ts:190)
  [TP4005-05] 중간 · 미리보기가 로딩에 머물거나 비교 기준이 없다고 잘못 표시합니다. 준수율 요청이 5xx로 끝나면 사본 조
  회가 시작되지 않고, 새 카드 3종은 재시도 버튼 없이 불러오는 중…에 머뭅니다. 버전 목록 조회가 실패한 상태에서 최신 확
  정본을 보면, 이전 확정본이 있어도 비교할 이전 확정본 없음이 표시됩니다. 선행 조회의 실패와 실제로 비교 기준이 없는
  상태를 구분하고 실패한 조회를 재시도할 수 있어야 합니다. OutputsPage.tsx:127 (apps/web/src/pages/outputs/
  OutputsPage.tsx:127), OutputsPage.tsx:286 (apps/web/src/pages/outputs/OutputsPage.tsx:286)
```

- 01 ~ 04 높음 → 수정 1([지시서](../specs/T-P4-005-fix1.md)). 05 · 06 중간 → F-1318 · F-1319.
- 리뷰어 확인: 기존 시험 단언 약화 · 건너뜀 추가 없음, [만들기] 권한 제한 목업과 같음, 미리보기 조회에도 서버 model.view · 사본 열람 검사 적용. 양식 · 표지 E2E와 F-1275 E2E는 002 병합 뒤.

## 재리뷰 1 — db06d76f · gpt-6.2-sol medium

```
• 치명 0 · 높음 1 · 중간 1 · 낮음 1
  db06d76f 재리뷰 결과, 작업본의 용어 사용 현황에 서버 표준 판정이 누락됩니다.
   이전 지적    판정    확인 근거
  ━━━━━━━━━━━  ━━━━━━  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   TP4005-01    일부    작업본 미리보기 3종이 열리고 변경 이력은 앞선 확정본과 비교합니다. 용어 사용 현황의 표준 판정 누
                        락은 R1에 남겼습니다. OutputsPage.tsx:277 (apps/web/src/pages/outputs/OutputsPage.tsx:277)
   TP4005-02    고침    선택한 테이블 범위, 관계명과 삭제 동작의 이전·이후 값, 개인정보 직접 지정 변경을 확인했습니다.
                        outputs-p4-005-page.test.ts:237 (apps/web/test/outputs-p4-005-page.test.ts:237)
   TP4005-03    고침    ERD 머리와 표제란에 제출 사본의 버전·문서·상태를 표시합니다. 회수 사례는 시험으로 확인했습니다.
                        outputsRules.ts:261 (apps/web/src/pages/outputs/outputsRules.ts:261)
   TP4005-04    고침    031 시험에는 F-1268 태그만 남겼고, 020 시험은 [만들기] 클릭 후 토스트와 POST 미전송을 단언합니
                        다. outputs-p4-005-page.test.ts:302 (apps/web/test/outputs-p4-005-page.test.ts:302), outputs-p4-
                        005-page.test.ts:338 (apps/web/test/outputs-p4-005-page.test.ts:338)
   TP4005-05    고침    준수율이나 버전 목록 조회가 실패하면 [다시 시도]를 표시하고, 성공하면 미리보기를 복구합니다.
                        outputs-p4-005-page.test.ts:258 (apps/web/test/outputs-p4-005-page.test.ts:258)
  [TP4005-R1] 높음 · workModel.ts:10
  작업본 속성에 서버의 표준 판정 ok가 있고 문서에 s가 없으면, 모델 트리에는 표준 용어로 표시되지만 용어 사용 현황의 행과
  사용 위치 수에서는 빠집니다. 새 조회 경로는 문서의 원본 속성을 전달하고 미리보기는 a.s === 'ok'만 집계합니다. BH-
  outputs-014와 목업의
  [TP4005-R1] 높음 · workModel.ts:10
  작업본 속성에 서버의 표준 판정 ok가 있고 문서에 s가 없으면, 모델 트리에는 표준 용어로 표시되지만 용어 사용 현황의 행과
  사용 위치 수에서는 빠집니다. 새 조회 경로는 문서의 원본 속성을 전달하고 미리보기는 a.s === 'ok'만 집계합니다. BH-
  outputs-014와 목업의 표준 용어 집계에 맞춰 기존 std-align 판정을 적용해야 합니다. 현재 시험은 작업본 응답에 s: 'ok'를
  미리 넣어 이 경로를 검증하지 않습니다. workModel.ts:10 (apps/web/src/pages/outputs/workModel.ts:10), treeSource.ts:104
  (apps/web/src/shell/treeSource.ts:104), outputs.html:169 (docs/ux/mockups/outputs.html:169)
  [TP4005-R2] 중간 · 후속 · OutputsPage.tsx:791
  변경 이력은 화면이 다시 렌더링될 때마다 전체 속성을 동기 비교합니다. 합성 모델 3만 속성에서 changeLogOf를 7회 실행했을
  때 1회당 298~467ms가 걸렸습니다. 화면에는 최대 6행을 표시하므로, 모델과 선택 범위가 같을 때 비교 결과를 재사용하면 반복
  계산을 줄일 수 있습니다. 수치는 Node에서 계산 함수만 측정한 값입니다. [OutputsPage.tsx:791]
```

- 02 · 03 · 04 · 05 고침, 01 일부. **R1(높음, 이번 수정의 회귀)** → 수정 2([지시서](../specs/T-P4-005-fix2.md)). R2(중간, 3만 속성 성능) → F-1321(수정 2에서 함께 고치면 닫음). 낮음 1은 화면 캡처에서 잃음.

## 재리뷰 2 — a627edb9 · gpt-6.2-sol medium

(첫 시도에서 리뷰어가 '지정 모델 확인 불가'로 리뷰를 하지 않음 → 조정자가 상태줄 모델을 알려 다시 지시)

```
• 치명 0 · 높음 1 · 중간 0 · 낮음 0
  a627edb9 재리뷰 2에서 이전 지적 두 건의 수정은 확인했습니다. 작업본 변경 이력에서 새 회귀가 재현됐습니다.
  • TP4005-R1 · 고침. 문서에 s가 없는 속성도 서버 판정이 ok면 표준 용어 행과 사용 위치 수에 포함됩니다. judgedOf는 공
    개 범위만 바뀌어 모델 트리와 기본 트리의 기존 동작을 유지합니다. workModel.ts:12 (apps/web/src/pages/outputs/
    workModel.ts:12) · treeSource.ts:79 (apps/web/src/shell/treeSource.ts:79)
  • TP4005-R2 · 고침. 모델·비교 사본·선택 범위가 같으면 계산을 재사용합니다. 기준이나 범위를 바꾸거나 편집한 작업본을
    다시 읽어 입력 데이터가 달라지면 재계산하는 의존성을 확인했습니다. OutputsPage.tsx:306 (apps/web/src/pages/
    outputs/OutputsPage.tsx:306) · OutputsPage.tsx:318 (apps/web/src/pages/outputs/OutputsPage.tsx:318)
  [TP4005-R21] 높음 · workModel.ts:13
  작업본과 직전 확정본의 속성이 같아도, 작업본에만 서버 표준 판정 ok를 입히면 변경 이력이 0건에서 1건으로 늘고 속성 변
  경 행이 표시됩니다. 동일한 모델 두 개를 실제 비교 함수에 전달해 재현했습니다. BH-outputs-014는 작업본 자료를 직전 확
  정본과 비교하도록 요구합니다. 서버 판정은 용어 사용 현황을 계산할 때 적용하고, 변경 이력에는 작업본 문서의 값을 전달
  해야 합니다. workModel.ts:13 (apps/web/src/pages/outputs/workModel.ts:13) · previewRows.ts:174 (apps/web/src/pages/
  outputs/previewRows.ts:174) · T-P4-005-fix1.md:12 
  관련 Vitest 8개 파일에서 112개가 통과했습니다. 위 회귀는 별도 입력으로 재현했습니다.
```

- R1 · R2 고침(F-1321 닫음). **R21(높음, 이번 수정의 회귀)** → 수정 3(high, [지시서](../specs/T-P4-005-fix3.md)).

## 재리뷰 3 — 3572d568 · gpt-6.2-sol high

```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
  T-P4-005 재리뷰 3 (3572d568) 통과.
  • TP4005-R21 · 고침. 서버 표준 판정은 용어 사용 현황에만 반영됩니다. 작업본과 직전 확정본의 속성이 같고 작업본에만 서버
    판정 ok가 있을 때 변경 이력은 0건, 모델 검토 결과는 동일, 용어 사용 위치 수는 1로 표시됨을 회귀 테스트로 확인했습니
    다. workModel.ts:14  ·
    outputs-p4-005-work.test.ts:49 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/web/test/outputs-p4-005-
    work.test.ts:49)
  • 확정본과 제출 사본의 용어 사용 현황과 변경 이력은 기존대로 사본의 entities를 사용합니다. useMemo는 termEntities를 포
    함한 모델 객체에 의존하므로 서버 판정만 바뀌어도 용어 사용 현황을 다시 계산합니다. OutputsPage.tsx:785 (/C:/Users/
    ysh/orca/workspaces/DBModeler/t-p3-102/apps/web/src/pages/outputs/OutputsPage.tsx:785) · previewRows.ts:39 (/C:/
    Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/web/src/pages/outputs/previewRows.ts:39) · OutputsPage.tsx:306 (/
    C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/web/src/pages/outputs/OutputsPage.tsx:306)
  관련 Vitest 3개 파일에서 35개 테스트가 통과했습니다. 기본 프로세스 풀은 EPERM으로 시작하지 못해 스레드 풀로 실행했습니
  다.
```

- **통과** — R21 고침. main 병합 5b47704c. E2E 019 · 008은 002 병합 뒤.
