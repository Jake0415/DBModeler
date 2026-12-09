치명 0 · 높음 3 · 중간 1 · 낮음 0

`e9895464` 재리뷰 결과 `outcome: failed`.

- **[TPG6F13-R1-01] 안 고쳐짐 · 높음.** 단계 이름 검사는 결재 패널의 현재 항목 안으로 제한됐습니다. 다만 개수를 세기 전에 숨겨진 항목을 제외하므로, 올바른 단계 하나와 숨겨진 `aria-current="step"` 항목 하나가 있어도 통과합니다. 패널 안의 모든 현재 단계 표시를 센 뒤 유일한 항목의 표시 여부와 이름을 확인해야 합니다. [state-check.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f13/e2e/states/state-check.ts:129)
- **[TPG6F13-R1-02] 안 고쳐짐 · 높음.** 일치하는 버튼이 0개면 실패합니다. 다만 페이지 전체에서 `확정 신청`으로 시작하는 버튼을 찾으므로, 모델 머리 버튼이 없어도 비활성 `확정 신청 계속` 버튼이 대신 통과할 수 있습니다. 목업과 구현에 공통으로 있는 `#confirm-btn`의 표시 여부와 비활성 상태를 확인해야 합니다. [state-check.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f13/e2e/states/state-check.ts:162) · [ConfirmButton.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f13/apps/web/src/pages/model-confirm/ConfirmButton.tsx:53)
- **[TPG6F13-R1-03] 고쳐짐.** 바구니 안에서 `도메인 그룹 *`과 `논리 타입 *` 콤보박스가 모두 보이는지 확인합니다. [states-gen.mjs](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f13/scripts/states-gen.mjs:132)
- **[TPG6F13-R1-04] 안 고쳐짐 · 높음.** 결과 표를 열 머리로 찾고 빈 표는 실패합니다. 예외 여부는 각 행의 `상태` 셀에서, 가져오기 문구는 `#from-import` 안에서 확인합니다. 다만 사전 검색은 행 전체에서 `산출`을 찾으므로 이름이 `산출`로 시작하지 않고 설명에만 `산출`이 있는 제외 대상도 통과합니다. 목업의 두 글자 검색 규칙에 맞춰 이름·약어의 접두사를 확인해야 합니다. [states-gen.mjs](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f13/scripts/states-gen.mjs:130) · [dictionary.html](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f13/docs/ux/mockups/dictionary.html:285)
- **[TPG6F13-R1-05] 안 고쳐짐 · 중간.** `review`·DA 조건을 검사하고 상태 불일치 이유를 `risk-v2`에 저장합니다. 다만 새 결재 문서 조회에서 404 등 비정상 응답이 오면 공용 데이터 준비가 중단돼 다른 시험도 실패합니다. 조회 실패 이유도 `problems['risk-v2']`로 전달해야 합니다. [mock-data.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f13/e2e/states/mock-data.ts:200) · [state-check.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f13/e2e/states/state-check.ts:19)

생성 함수를 메모리에서 실행한 결과, 줄바꿈 형식을 통일한 뒤 커밋된 spec과 일치했습니다. 실행 선언 36개와 `fixme` 48개를 확인했습니다. Playwright는 미실행입니다.