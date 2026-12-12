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
