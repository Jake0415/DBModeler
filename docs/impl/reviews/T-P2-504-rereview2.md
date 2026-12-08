치명 0 · 높음 5 · 중간 0 · 낮음 0

T-P2-504 재리뷰 2 · `f4a6ba3...bc190d8` · outcome `failed`. 지정 범위의 diff와 관련 사양을 대조했습니다. `git diff --check` 종료 코드 0. 시험은 실행하지 않았습니다.

- **TP2504-01 안 고침** · 용어를 바꾼 직후 클릭하는 경로는 막았습니다. 다만 `openApply`는 `noPick`을 검사한 뒤 다른 행의 신청 문서 조회를 기다립니다. 그사이 입력을 A에서 B로 바꾸면, 대기 전 렌더의 `screenPicks`가 A의 `termId`로 미리보기를 요청합니다. 수정 2 지시서 01은 요청 시점의 입력과 선택이 일치하도록 요구합니다. [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/StandardizePage.tsx:288)
- **TP2504-03 안 고침** · 모든 `skip` 행을 신청에서 제외합니다. 다만 새로 `gone`이 된 행은 사유를 보여 주기 위해 멈추는 분기에서 빠집니다. 다른 행의 적용이 성공하면 완료 화면으로 이동해 그 행이 삭제됐다는 사유를 볼 수 없습니다. 수정 2 지시서 03은 제외한 행의 사유 표시도 요구합니다. [flow.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/flow.ts:157)
- **TP2504-05 안 고침** · 미확인 이름과 새 물리명 변경을 함께 표시합니다. 확인 상태는 여전히 행 단위라 이미 확인한 이름이 있는 행에서 물리명만 바뀌어도 행 전체의 확인이 풀립니다. 수정 2 지시서 05는 칸 단위 확인을 요구합니다. [flow.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/flow.ts:81)
- **TP2504-06 안 고침** · 목록 재조회 실패는 처리합니다. 영역 재조회가 실패하면 상위 화면이 `AreaFail`로 전환되면서 `forcedRO`를 가진 `StdScreen`이 언마운트됩니다. 오류 화면에서 영역만 다시 읽어 성공하면 `forcedRO`가 `false`로 초기화되어 목록 재조회 성공을 확인하기 전에 편집이 열릴 수 있습니다. 수정 2 지시서 06과 BH-standardize-043·045의 복구 조건을 충족하지 못합니다. [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/StandardizePage.tsx:41)
- **TP2504-R1-01 고침 확인** · 같은 본문과 키로 재시도하고, `applied: 0`과 `review`를 받으면 보관한 미리보기로 창을 유지하며 재검토 항목을 표시합니다. [flow.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/flow.ts:141)
- **TP2504-R1-02 고침 확인** · 승인 띠는 승인 행만 적용 창에 넘깁니다. 미리보기 실패와 창 취소 경로에서 다른 행의 선택, 예외·비대상 기록과 사유가 유지됩니다. [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/StandardizePage.tsx:471)

**[TP2504-R2-01] 높음 · StandardizePage.tsx:697**

- 문제 · 승인 띠의 적용 창을 띄운 뒤 목록 갱신에서 승인 행이 사라지면, `applySet`에 남은 ID를 현재 `rowsById`에서 찾지 못합니다. 적용 창이 `undefined`인 행의 `itemId`를 읽으면서 렌더링에 실패합니다.
- 근거 · 수정 2에서 승인 행 ID를 고정해 보관하는 경로가 추가됐습니다. T-P2-504 §5.4와 ST-R07은 사라진 대상을 적용 창에서 재검토로 표시하도록 요구합니다. [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/StandardizePage.tsx:697)
- 제안 · 적용 창에 승인 행의 표시 정보를 함께 보관하고, 최신 목록에서 사라진 행은 적용 대상에서 제외해 재검토 사유를 표시합니다.