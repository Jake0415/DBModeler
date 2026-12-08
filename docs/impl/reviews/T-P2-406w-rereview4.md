치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

`84f4b88...88c95c9` 재리뷰 결과 `succeeded`. 테스트는 실행하지 않았습니다.

**TP2406w-R3-01 고침.** `refresh()`가 `parked`보다 `state.lock`을 먼저 처리합니다. 검토 중·확정 상태로 재연결하면 저장 사유와 재연결 알림에 ‘버전 잠김’이 표시되고, `retry: false`로 [다시 시도]가 숨겨집니다. 미확인 편집은 `held`에 보관되며 쓰기 송신은 차단됩니다. 추가된 단위 테스트는 두 잠금 상태에서 이 조건을 확인하도록 작성됐습니다. [session.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/src/pages/model/collab/session.ts:450) · [ModelHead.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/src/pages/model/ModelHead.tsx:43) · [단위 테스트](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/test/model-collab-units.test.ts:575)

잠금 없는 `parked` 경로는 ‘서버 저장 실패’ 문구와 [다시 시도] 표시를 유지합니다. [session.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/src/pages/model/collab/session.ts:456) · [기존 회귀 테스트](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/test/model-collab-units.test.ts:553)