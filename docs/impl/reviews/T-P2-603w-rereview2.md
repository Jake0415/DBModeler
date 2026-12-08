치명 0 · 높음 0 · 중간 1 · 낮음 0

**통과 · `succeeded`** · 막는 실패 0건.

- **TP2603w-01 고침.** `lockKey`는 406w 세션의 원본 잠금 사유와 버전으로 구성됩니다. 같은 안내 문구를 쓰는 `confirmed` → `next` 전환과 버전만 바뀌는 전환에서 버전 목록을 다시 읽습니다. 추가 시험은 각 전환에서 GET 1건, 같은 키를 다시 받으면 GET 0건을 단언합니다. [host.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model-confirm/host.ts:45) · [useConfirmCtl.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model-confirm/useConfirmCtl.ts:98) · [전환 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/test/model-confirm-wire.test.ts:149)
- 여섯 잠금 사유는 머리 [확정 신청]의 비활성화와 이유 표시, 열린 PN-38의 제출 차단 및 제출 직전 검사에 전달됩니다. 기존 `review` 시험은 제출 POST 0건을 단언합니다. [머리 버튼 판정](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model-confirm/confirmRules.ts:185) · [제출 직전 검사](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model-confirm/ConfirmPanel.tsx:52) · [제출 차단 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/test/model-confirm-wire.test.ts:132)
- **TP2603w-02 고침.** 재리뷰 1 판정을 유지합니다. `?snap=` 진입 시 406w 조회 전용 경로를 사용하고 같은 영역에서 사본으로 이동하면 열린 패널을 닫습니다. [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model/ModelPage.tsx:213) · [패널 닫기](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model-confirm/useConfirmCtl.ts:107)

**[TP2603w-R2-01] 중간 · 후속 · [session.ts:627](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model/collab/session.ts:627)**  
문제 · 실제 406w 세션은 첫 잠금 이후 `state` 알림으로 잠금 사유를 갱신하지 않습니다.  
근거 · `!state.lock` 조건에서만 잠금을 설정하고 `lockNow`는 버전을 저장하지 않습니다. 추가 시험은 메모리 포트에서 두 값을 직접 바꿔 `/model`의 재조회 동작을 검증합니다.  
제안 · 406w 후속 작업에서 잠긴 세션에도 후속 사유와 버전을 전달하고 실제 알림 경로를 시험합니다.

`239b98a...7be9ad5` 정적 검토와 `git diff --check`를 완료했습니다. 테스트는 실행하지 않았습니다.