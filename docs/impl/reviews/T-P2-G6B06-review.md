치명 0 · 높음 17 · 중간 0 · 낮음 0

- **[TPG6B06-01] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:229)**  
  **문제** BH-model-384는 첫 클릭에서 값이 그대로인지 확인하지 않아 즉시 적용되는 회귀를 놓친다. 최종 검사도 행 전체에서 `예`를 찾는다.  
  **근거** BH-model-384 · `model.html` 1609–1626. **제안** 필수 셀을 지정해 첫 클릭 직후에는 기존 값, 두 번째 클릭 뒤에는 두 행 모두 `예`인지 확인한다.
- **[TPG6B06-02] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:279)**  
  **문제** BH-model-387의 화면 안 표시만으로는 가운데 맞춤을 검증할 수 없고, 제약 탭과 표 보기 유지도 빠졌다. BH-model-389는 도메인 검색, BH-model-390은 용어가 가리키는 엔터티의 실제 강조, BH-model-391은 선택한 속성의 유지가 빠졌다.  
  **근거** 각 BH 행 · `model.html` 1651, 2893–2914. **제안** 각 행에서 요구하는 중앙 위치, 탭, 검색값, 강조 대상과 선택 유지 상태를 직접 단언한다.
- **[TPG6B06-03] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:324)**  
  **문제** BH-model-392는 트리 드래그에 사전 드래그용 `dropping`을 기대한다. BH-model-393은 좌표가 8의 배수인지만 확인하므로 엔터티가 항상 원점에 놓여도 통과한다.  
  **근거** `model.html` 1985–1993, 3191–3195, 3240. **제안** 트리 드래그의 `placing` 표시와 시스템 전체 ERD 예외를 확인하고, 놓은 지점의 격자 보정 좌표를 실제 배치 좌표와 비교한다.
- **[TPG6B06-04] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:458)**  
  **문제** BH-model-403의 속성 삭제는 확인 창 표시만 검사해 속성 표와 같은 영향 미리보기인지 알 수 없다. BH-model-404는 메뉴 표시와 아래로 이동 토스트만 확인해 순서 변경, PK 변경, 되돌리기를 놓친다.  
  **근거** BH-model-403·404 · `model.html` 3340–3343. **제안** 같은 속성의 삭제 확인 내용을 비교하고, 이동 가능한 속성의 순서 및 PK 상태를 동작 전후와 실행 취소 뒤에 확인한다.
- **[TPG6B06-05] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:493)**  
  **문제** BH-model-406은 전체 보기와 미배치 항목에서 메뉴 클릭 뒤 토스트를 기대한다. 목업은 두 경우에 메뉴를 비활성화하고 이름과 툴팁에 이유를 표시한다. 정상 제거 뒤에도 전체 보기의 엔터티와 관계가 남는지 확인하지 않는다.  
  **근거** `assets/app.js` 3318–3320, 3389–3397 · `model.html` 3196–3199. **제안** 트리 메뉴의 `aria-disabled`와 이유를 검증하고, 제거 후 전체 보기에서 엔터티와 관계를 확인한다.
- **[TPG6B06-06] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:529)**  
  **문제** BH-model-408은 관계선이 처음에 표시되는지 준비하거나 확인하지 않고 두 토스트만 검사한다. 화면에서 선이 바뀌지 않아도 통과한다.  
  **근거** BH-model-408 · `model.html` 3224–3226. **제안** 두 엔터티를 보기에 배치한 뒤 관계선의 표시 → 숨김 → 복원과 관계 및 FK 유지를 확인한다.
- **[TPG6B06-07] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:541)**  
  **문제** BH-model-409는 FK가 이미 있는 같은 관계의 메뉴를 두 번 연다. 첫 단언은 `관계 삭제`만 보여도 통과하며 `FK 만들기`를 실행하지 않는다.  
  **근거** BH-model-409 · `model.html` 3228–3237. **제안** FK 누락 관계에서 명령을 실행해 컬럼 추가와 토스트를 확인하고, 이름이 겹치는 관계에서는 해소 창과 취소 문구를 검증한다.
- **[TPG6B06-08] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:553)**  
  **문제** BH-model-410은 물리 보기 전환 실패를 무시하고 첫 `FK_` 행을 고른다. 어떤 실패 조건인지 준비하지 않은 채 아무 `게이트 A:` 토스트도 허용한다.  
  **근거** BH-model-410 · `model.html` 3228–3233. **제안** 물리 보기 진입과 관계를 명시하고, 준비한 실패 조건에 해당하는 전체 문구 및 FK 미생성을 확인한다.
- **[TPG6B06-09] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:582)**  
  **문제** BH-model-412는 이름 오류를 창 안의 `alert`로 기대하지만 목업은 별도 토스트를 띄운다. 복제본의 배치·위치·숨긴 선도 검사하지 않으며, BH-model-414는 열림 안내만으로 전체 맞춤을 통과시킨다.  
  **근거** `model.html` 3151, 3166–3175 · `assets/app.js` 3726. **제안** 오류 토스트를 확인하고, 배치와 숨긴 선이 있는 보기를 복제한 뒤 내용과 뷰포트를 검사한다.
- **[TPG6B06-10] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:649)**  
  **문제** BH-model-416은 엔터티 삭제만 다뤄, 순서가 바뀐 속성이나 관계 대신 같은 인덱스의 다른 대상을 수정하는 회귀를 놓친다. BH-model-417은 15초 만료, 사용자·영역 불일치, 작업본에 대상이 없는 경우를 검사하지 않는다.  
  **근거** `model.html` 3326–3333, 3365–3373. **제안** 속성·관계 재배치 후 이름으로 대상을 찾는지 확인하고, 토큰 거부 조건별로 미실행과 해당 안내를 검증한다.
- **[TPG6B06-11] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:697)**  
  **문제** BH-model-418은 `사전 화면 열기`가 모델 화면으로 넘어온다고 가정해 `dictopen`을 구현의 저장소 키에 직접 넣는다. 목업의 해당 메뉴는 사전으로 이동한다.  
  **근거** `assets/app.js` 3364–3378 · `model.html` 3361–3367. **제안** 모델 화면의 미지원 명령 처리를 목업과 같은 이벤트 경로로 검사한다.
- **[TPG6B06-12] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:1038)**  
  **문제** BH-model-426은 확정 신청 직후 목업이 표시하는 `문서 ID + 단계` 대신 `v숫자`로 시작하는 문구를 기대한다. BH-model-427·428은 알림과 편집 차단을 함께 확인하지 않아 토스트를 띄우면서 편집을 허용해도 통과한다.  
  **근거** BH-model-426–428 · `model.html` 309–318. **제안** 신청 문서와 단계에 맞는 위험 토스트를 검사하고, 역할·권한 변경 후 F2 입력 칸이 열리지 않는지 확인한다.
- **[TPG6B06-13] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:765)**  
  **문제** BH-model-440은 기존 속성의 이름과 필수만 확인해 타입·길이·도메인 적용이나 정의·예외 사유 손실을 놓친다. BH-model-442는 기존 속성을 쓸 수 있는 행만 준비해 일괄 선택이 비활성 행을 바꿔도 통과한다.  
  **근거** BH-model-440·442 · `model.html`의 `dupFlow`·`fkApply`. **제안** 부모와 자식의 값을 다르게 준비해 적용·보존 결과를 확인하고, 일괄 선택 시험에는 쓸 수 없는 행을 섞는다.
- **[TPG6B06-14] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:900)**  
  **문제** BH-model-446은 창을 취소하는 경로만 검사해, 확정 시 관계 유형이나 손자 FK 중 한쪽만 바뀌어도 통과한다.  
  **근거** BH-model-446 · `model.html` 3041–3068. **제안** 같은 조건에서 확정해 식별 전환과 손자 FK가 함께 적용되는지 확인한다.
- **[TPG6B06-15] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:915)**  
  **문제** BH-model-447은 그대로 일반 속성인 컬럼만 삭제한다. 토스트를 띄운 뒤 상태가 달라진 컬럼이 없어 삭제 시점 재검사를 제거해도 통과한다.  
  **근거** BH-model-447 · `model.html` 974–978. **제안** 클릭 전에 남긴 컬럼을 PK나 FK로 바꿔 보존 여부와 건너뛴 건수 또는 미삭제 안내를 확인한다.
- **[TPG6B06-16] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:937)**  
  **문제** BH-model-448은 숫자가 붙은 칩, 선택 표시, 패널 최상단 배지만 확인한다. 항목이 전혀 걸러지지 않거나 묶음별 머리 건수가 바뀌어도 통과한다.  
  **근거** BH-model-448 · `model.html` 1264–1287. **제안** 막음과 경고를 함께 준비하고, 실제 표시 항목·칩 건수·묶음 머리를 필터 전후로 대조한다.
- **[TPG6B06-17] 높음 · [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b06/e2e/behaviors/model-g6b06.spec.ts:949)**  
  **문제** BH-model-450은 허용 문구와 임의의 숫자만 확인해 저장한 정책을 무시하거나 기본 기준이 틀려도 통과한다.  
  **근거** BH-model-450 · `model.html` 1288 · `assets/app.js` 1899–1901. **제안** 기본값 `막음 · 경고 · 5자`와 정책에서 저장한 비기본값이 각각 표시되는지 확인한다.

**outcome `failed`** · 지정 diff와 사양을 읽기 전용으로 검토했습니다. 장부에 기록된 배정 재검토·제외 15행을 반영했습니다. Playwright는 실행하지 않았습니다.