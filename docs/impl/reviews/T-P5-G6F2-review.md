# T-P5-G6F2 리뷰

## 리뷰 1 — gpt-6.2-sol · medium · e87a74de

치명 0 · 높음 1 · 중간 4 · 낮음 0

**[TP5G6F2-01] 높음 · BH-import-021의 미해결 상태 표시 누락**  
기존 `test.fixme`를 일반 `test`로 바꿨습니다. D-178은 첫 분류 단언의 실패를 확인했고, 작업자 보고에는 해당 시험의 완료 결과가 없습니다. 지시서 §할 일 3에 따라 G6F6에서 고칠 시험임을 `test.fixme`와 D-178 참조로 명시하고, 검증 보고에도 미해결로 기록하세요. [p5-104-import-ddl.spec.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/e2e/behaviors/p5-104-import-ddl.spec.ts:670) · [D-178](D:/project/DBModeler/docs/impl/decisions/D-178-p5-import-build-mockup.md)

**[TP5G6F2-02] 중간 · MS-db-catalog-7·8의 비교 기준 선택값 미검증**  
`확정본`과 `작업본`은 같은 선택 상자에 항상 들어 있습니다. 문구 검사만으로는 `basis=work`가 무시되어도 MS-8이 통과할 수 있습니다. `기준 모델`의 실제 선택값을 각각 `conf`와 `work`로 단언하고, MS-8의 `[다름]` 눌림 검사는 유지하세요. [states-gen.mjs](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/scripts/states-gen.mjs:123) · [목업 db-catalog.html](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/docs/ux/mockups/db-catalog.html:200)

**[TP5G6F2-03] 중간 · MS-db-catalog-12의 가져오기 숨김 미검증**  
기관 담당자에게 안내가 보이는지만 검사합니다. 안내와 함께 선택 체크박스나 `[모델로 가져오기]` 버튼이 노출돼도 통과합니다. C3 계약 §1에 따라 후보가 있는 상태에서 두 조작 요소가 모두 숨겨졌는지 단언하세요. [states-gen.mjs](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/scripts/states-gen.mjs:131) · [C3 계약 §1](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/docs/ux/review/customer-feedback-1201/12-c3-contract.md:23)

**[TP5G6F2-04] 중간 · MS-db-catalog-13·14의 보관 조회 범위 미검증**  
MS-13은 보관 원천이나 판을 준비하지 않아 빈 보관 화면에서도 통과합니다. MS-14는 거부 안내와 함께 원천이나 탭이 노출돼도 통과할 수 있습니다. C3 계약 §4에 맞춰 보관 원천과 판을 준비한 뒤 Admin·감리는 읽기 전용 탭과 판을 볼 수 있고, 모델러에게는 원천 선택과 탭이 숨겨지는지 확인하세요. [mockup-states.spec.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/e2e/states/mockup-states.spec.ts:27) · [C3 계약 §4](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/docs/ux/review/customer-feedback-1201/12-c3-contract.md:89)

**[TP5G6F2-05] 중간 · MS-import-1의 기본 DDL 입력 상태 미검증**  
`가져오기` 제목과 `DDL` 문구만 검사해 DDL 입력란과 읽기 미리보기가 빠져도 통과할 수 있습니다. 목업 기본 상태에 맞춰 DDL 탭의 선택 상태, 편집 가능한 입력란, 읽기 전 미리보기 안내를 단언하세요. [mockup-states.spec.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/e2e/states/mockup-states.spec.ts:60) · [목업 import.html](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/docs/ux/mockups/import.html:29)

세 건의 `riskyWhy`는 기존 사용자 API 요청에 사유만 추가합니다. 변경분에 DB 직접 삽입은 없었고, 사용자 이름·역할·담당 범위와 파일별 시드 복원 절차는 그대로였습니다. 상태 시험의 추적 태그와 계정 배정을 대조했습니다. 생성기를 메모리에서 실행한 결과 커밋의 생성물과 일치했고, P5 16건이 활성화되어 전체 활성 85건과 P6 `fixme` 5건이 산출됐습니다. 현재 `main`의 입력으로도 같은 결과를 확인했습니다. `git diff --check`는 통과했고, E2E는 재실행하지 않았습니다.

## 조정자 판정
- 높음 TP5G6F2-01(BH-import-021을 fixme에서 풀었는데 제품 결함으로 실패): 수정 회차를 내지 않고 **병합 순서로 푼다** — G6F2를 따로 병합하지 않고, G6F2 위에서 만든 T-P5-G6F6(D-178 제품 결함 수정 + 같은 시험의 배치 단언 정정)이 리뷰를 통과하면 G6F6 브랜치를 한 번에 병합한다(G6F2 커밋 포함). G6F6이 시험을 통과시키지 못하면 그때 fixme + D-178 참조로 되돌린 뒤 병합.
- 중간 TP5G6F2-02 ~ 05(상태 시험 단언 보강) → followups F-1722 ~ F-1725.

## 병합
- G6F2는 따로 병합하지 않고 G6F6 브랜치(f424c0a3)와 함께 병합 — TP5G6F2-01 해소(BH-import-021 p5-104 E2E 22 통과, G6F6 재리뷰 3 통과).
