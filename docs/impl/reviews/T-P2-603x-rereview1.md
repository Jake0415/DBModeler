치명 0 · 높음 0 · 중간 1 · 낮음 0

- **TP2603x-01 고침 확인.** `readRelations`가 `noFk`를 보존해 화면 검증의 `toDdlExtra`로 전달합니다. 회귀 시험은 FK 제외 사유가 있으면 막음 0건, 사유가 없으면 막음 1건과 관계명 표시를 확인합니다. [docView.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model/docView.ts:63)
- **TP2603x-02 고침 확인.** `ConfirmPanel`이 제출 시점의 문서 리비전을 422 항목과 함께 저장합니다. `useConfirmCtl`은 현재 리비전과 일치할 때만 해당 항목을 사용하고, 편집 후에는 최신 화면 검증 결과를 배지와 패널에 표시합니다. [ConfirmPanel.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model-confirm/ConfirmPanel.tsx:67) · [useConfirmCtl.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model-confirm/useConfirmCtl.ts:91)

**[TP2603x-R1-01] 중간 · `apps/web/test/model-confirm-wire.test.ts:122` · followups 후보**

- 문제 — 새 시험은 422 응답을 받은 뒤 편집하는 순서만 다룹니다.
- 근거 — 수정 지시서 02는 422 항목을 제출 시점 리비전에 연결하도록 요구합니다. 현재 시험에서는 제출 시점과 응답 시점의 리비전이 같아, 응답 시점 리비전을 잘못 저장해도 이를 구분할 수 없습니다.
- 제안 — 신청 응답을 지연시키고 대기 중에 문서를 편집한 뒤, 늦게 도착한 422 항목이 배지와 검증 패널에 반영되지 않는지 확인합니다. [model-confirm-wire.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/test/model-confirm-wire.test.ts:122)

`outcome: succeeded` · `44eab9a...8207a61` 정적 재리뷰 및 `git diff --check` 완료. 테스트 미실행.