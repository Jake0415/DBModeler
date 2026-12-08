치명 0 · 높음 5 · 중간 0 · 낮음 0

T-P2-504 재리뷰 3 · `bc190d8...43417dd` · outcome `failed`

- **TP2504-01 · 안 고침.** 용어 입력 A → B는 차단합니다. 신청 문서 조회를 기다리는 동안 다른 행의 처리 방법을 `relink`에서 `request_term`으로 바꾸면, `buildPicks`는 클릭 시점의 `sels`로 이전 처리 방법을 보냅니다. `stalePicks`는 용어만 검사합니다. 수정 3 지시서 01에 맞게 전송 직전에 현재 처리 선택도 대조해야 합니다. [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/StandardizePage.tsx:395)
- **TP2504-03 · 안 고침.** `seedReview`와 `excludedOf`가 제외 사유를 모으지만, 완료 알림은 처음 세 행만 보여 줍니다. 예를 들어 네 번째 행이 삭제된 경우 완료 후에는 `외 1건`만 표시되어 행과 사유를 확인할 수 없습니다. 수정 3 지시서 03에 맞게 완료 결과에서 전체 제외 내역을 확인할 수 있어야 합니다. [rules.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/rules.ts:195)
- **TP2504-05 · 안 고침.** 재미리보기에서는 확인한 이름을 유지합니다. 적용 응답이 같은 행의 물리명 변경만 재검토로 돌려주면 `afterApply`가 행 전체의 확인을 지워 이름도 미확인으로 돌아갑니다. 수정 3 지시서 05에 맞게 서버 응답도 변경된 칸만 확인 해제해야 합니다. [flow.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/flow.ts:209)
- **TP2504-06 · 고침 확인.** 강제 조회 전용 상태가 `AreaFail` 전환 뒤에도 상위 화면에 남습니다. 화면이 다시 열리면 `verifyRelease`가 영역·권한·목록 재조회를 확인하고, 같은 세대의 상태만 해제합니다. [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/StandardizePage.tsx:276)
- **TP2504-R2-01 · 안 고침.** 보관한 행 정보로 렌더링 오류를 막고 삭제 사유를 표시합니다. 다만 승인 행 A가 목록에서 사라진 뒤 남은 B의 적용이 `ALIGN_BASIS_CHANGED`를 받으면, 자동 재미리보기가 원래 `picks`를 사용해 A도 다시 보냅니다. 수정 3 지시서 R2-01과 ST-R07에 맞게 자동 재미리보기에도 `gone` 제외를 적용해야 합니다. [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/StandardizePage.tsx:467)

**[TP2504-R3-01] 높음 · flow.ts:143**

- 문제 · 이름 `B`를 확인한 뒤 `C`로 바뀌었다가 다시 `B`가 되면, 새 확인 없이 예전 확인이 되살아나 행이 적용 대상에 들어갑니다.
- 근거 · `putChanged`가 칸 값이 바뀌어도 이전 확인 서명을 보관합니다. 수정 3 지시서 05는 값이 바뀐 칸을 다시 확인하도록 요구합니다. [flow.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/flow.ts:143)
- 제안 · 칸 값이 바뀌는 즉시 해당 칸의 확인 서명을 지우고, 그대로인 칸의 확인은 유지합니다.

수정 3 지시서와 이전 리뷰는 `t-p2-406r` 워크트리에서 읽었습니다. `git diff --check`는 종료 코드 0이었으며, 테스트는 실행하지 않았습니다.