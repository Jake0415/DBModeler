치명 0 · 높음 2 · 중간 1 · 낮음 0

**[TP2406r3-01] 높음 · WorkPanel.tsx:116**  
문제 — 첫 `seq` 알림으로 비교를 갱신할 때 이전 `/changes` 응답을 재사용합니다. 응답이 순번 42까지 읽은 뒤 동료가 43에서 엔터티를 추가하고 브라우저가 첫 알림으로 43을 받으면, 새 비교에 그 엔터티가 표시되지만 ‘남이 바꿈’ 표시 없이 기본 선택됩니다. 요청도 `baseSeq=43`을 보내므로 서버의 기준 이후 변경 검사에 걸리지 않아 기본 선택 그대로 엔터티를 지울 수 있습니다.  
근거 — 설계 §13.1은 동료가 바꾼 항목을 표시하고 기본 해제하도록 요구합니다. 현재 첫 알림 시험은 문서와 변경 이력을 고정한 채 순번만 바꿉니다. [비교 갱신](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r3/apps/web/src/pages/model/panel/WorkPanel.tsx:116) · [설계 §13.1](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r3/docs/arch/01-backend-architecture-v1.md:309) · [첫 알림 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r3/apps/web/test/model-recover-page.test.ts:635)  
제안 — 첫 알림으로 비교를 활성화하기 전에 해당 순번까지의 변경 이력을 확보하세요. `/changes` 조회 이후 도착한 동료 편집이 표시되고 기본 해제되는지 검증하세요.

**[TP2406r3-02] 높음 · WorkPanel.tsx:110**  
문제 — 시점 조회가 끝나면 최신 Y.Doc으로 비교하지만, `baseSeq`는 조회를 시작한 렌더의 값입니다. 조회 중 순번이 40에서 42로 오르면 42의 변경이 비교에 보여도 요청은 40을 보내므로, 표시된 변경을 사용자가 선택해도 409가 날 수 있습니다. 409 응답을 기다리는 동안 알림이 오는 경우에도 같은 문제가 재비교에서 반복됩니다.  
근거 — 작업 지시서 2항은 비교 문서와 `appliedSeq`를 같은 동기 구간에서 읽도록 요구합니다. 현재 시험은 비교 창이 만들어진 뒤에만 순번을 올립니다. [비교 생성](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r3/apps/web/src/pages/model/panel/WorkPanel.tsx:102) · [작업 지시서](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r3/docs/impl/specs/T-P2-406r3.md:12) · [순번 고정 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r3/apps/web/test/model-recover-page.test.ts:622)  
제안 — 시점 조회가 끝난 뒤 세션의 현재 순번과 Y.Doc을 한 동기 구간에서 읽고, 요청에는 그때 묶은 순번을 사용하세요. 조회 응답을 지연시켜 그 사이에 순번이 오르는 경우를 검증하세요.

**[TP2406r3-03] 중간 · WorkPanel.tsx:123**  
문제 — 이미 순번이 묶인 비교를 열어 둔 상태에서 provider가 교체되면, 현재 세션의 `appliedSeq`가 `null`이어도 기존 `cmp.baseSeq`로만 동기화 여부를 판정합니다. 연결 상태가 먼저 편집 가능으로 돌아오면 첫 `seq` 알림 전에도 되돌리기 버튼이 활성화될 수 있습니다.  
근거 — 작업 지시서 3항은 새 provider의 첫 알림 전에도 버튼을 흐리게 표시하도록 요구합니다. [버튼 판정](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r3/apps/web/src/pages/model/panel/WorkPanel.tsx:123) · [작업 지시서](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r3/docs/impl/specs/T-P2-406r3.md:13)  
제안 — 현재 세션의 `null` 상태도 버튼과 요청 진입점에서 확인하세요. 첫 알림이 온 뒤 기존 비교를 다시 활성화할 때는 그 비교에 묶인 순번을 유지하세요.

**결과 `failed`** · `970743b...92d5879` 정적 리뷰와 `git diff --check`를 수행했습니다. 테스트는 실행하지 않았습니다.