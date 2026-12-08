치명 0 · 높음 1 · 중간 0 · 낮음 0

**[TP2603w-01] 안 고침 · 잠금 전환 시 목록 갱신 누락**  
문제 · `confirmed`와 `next`가 같은 안내 문구로 변환됩니다. 같은 탭에서 잠금이 `confirmed` → `next`로 바뀌어도 컨트롤러가 문구만 비교하므로 버전 목록을 다시 읽지 않습니다.  
근거 · 수정 1 지시서 01은 잠금 전환 시 버전 목록 갱신을 요구합니다. 여섯 잠금 사유가 머리 버튼과 PN-38 제출 직전 검사에 전달되며, `review` 시험은 버전 목록 재조회와 제출 POST 0건을 단언합니다. [host.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model-confirm/host.ts:32) · [useConfirmCtl.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model-confirm/useConfirmCtl.ts:98) · [model-confirm-wire.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/test/model-confirm-wire.test.ts:132)  
제안 · 세션 잠금의 원본 사유와 버전 값을 기준으로 재조회하고 `confirmed` → `next` 전환을 시험에 추가하세요.

**[TP2603w-02] 고침** · `?snap=`은 진입 즉시 기존 406w 읽기 전용 판정과 쓰기 가드를 사용합니다. 변경부에서 별도 쓰기 경로는 발견되지 않았습니다. 같은 영역에서 사본으로 이동하면 신청·검증 패널의 공통 상태가 닫히며, 작업본으로 돌아오면 주소에서 부여한 잠금이 해제되어 기존 편집 권한 판정이 다시 적용됩니다. [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model/ModelPage.tsx:213) · [useConfirmCtl.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model-confirm/useConfirmCtl.ts:106)

결과 `failed` · 막는 실패 1건. `9f8eef4...239b98a` 정적 검토와 `git diff --check`를 수행했습니다. 테스트는 실행하지 않았습니다.