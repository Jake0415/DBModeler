# T-P6-R02 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 c4a81b06) — 높음 2

Worker term_73e66233-8a9c-4cd5-85e8-10cd68b5f6e1 ended its turn without sending worker_done for task "역할: reviewer" (task_262851265ef5).
The Dispatch is still open. Answer it with your Orca CLI's `orchestration send --to dispatch:ctx_259fe594529e --subject '<topic>' --body '<guidance>'`, retry it, or stop the worker.
If it is idle on purpose, leave it: its later idle turns are not reported until you write to it.
Last output:
치명 0 · 높음 2 · 중간 0 · 낮음 0

**[TP6R02-01] 높음 · [e2e/behaviors/req-g6b16-c.spec.ts:126](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/e2e/behaviors/req-g6b16-c.spec.ts:126)**

문제는 `asDrawn`이 가져온 속성의 `s`와 `term`을 삭제해 일반 속성 입력과 다른 상태를 만든다는 점입니다. 일반 입력은 용어를 고르면 `s='ok'`와 `term`을 저장하고, 이름만 입력하면 `s='unreg'`를 저장합니다. 공동 편집으로 저장하므로 DB 직접 삽입은 없고, `T-HAVE` 판정과 표준 맞추기 적용도 실제 경로를 탑니다. 다만 시험의 출발 상태가 D-180에서 요구한 방식으로 준비되지 않습니다. 근거는 D-180 결정 2항과 [ModelPage.tsx:1076](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/web/src/pages/model/ModelPage.tsx:1076)입니다.

고칠 방향은 용어를 선택하지 않고 화면에서 이름을 입력하거나, D-180이 허용한 별도 이름으로 준비해 실제 판정이 `T-HAVE`에 도달하도록 하는 것입니다. 기존 적용 전후 단언은 유지합니다.

**[TP6R02-02] 높음 · [e2e/behaviors/req-g6b16-b.spec.ts:308](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/e2e/behaviors/req-g6b16-b.spec.ts:308)**

문제는 LG-R04가 Esc로 메뉴를 닫은 뒤 관계 도구가 계속 켜져 있어야 통과한다는 점입니다. 목업은 Esc에서 메뉴를 닫고 선택 도구로 돌아갑니다. 목업에도 FK 깊이별 상단 배치와 캔버스 위로 펼쳐지는 관계 메뉴가 있어, 메뉴가 노드를 덮을 수 있다는 사실만으로 제품 결함을 판정할 근거는 부족합니다. 해당 좌표의 겹침은 실행해서 확인하지 않았습니다. 근거는 [model.html:2161](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/docs/ux/mockups/model.html:2161), [model.html:2313](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/docs/ux/mockups/model.html:2313), [import.html:307](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/docs/ux/mockups/import.html:307)입니다.

고칠 방향은 관계 메뉴에서 기본값인 `1:N 비식별`을 명시적으로 선택한 뒤 부모와 자식을 클릭하는 것입니다. 목업과 제품 모두 이 경로에서 메뉴를 닫고 관계 도구를 유지합니다.

`main...c4a81b06`에서 추적 태그는 모두 유지됐습니다. PH-R04는 도메인 선택 단언을 비표준 속성으로 옮기고, 표준 속성에는 목업과 같은 잠금 사유를 확인합니다. PN-38과 R-14도 표준 맞추기 준비를 제거한 뒤 각각 확정 신청과 DDL 다운로드·감사·권한 단언을 유지합니다. `git diff --check`는 통과했고, E2E는 이번 리뷰에서 재실행하지 않았습니다.
Full output: orchestration worker-read --dispatch ctx_259fe594529e
[payload] {"taskId":"task_262851265ef5","dispatchId":"ctx_259fe594529e","handle":"term_73e66233-8a9c-4cd5-85e8-10cd68b5f6e1","stopReason":"finished"}


- 조정자 판정: 높음 2 → 수정 1. 덧붙임: 제품이 Esc 뒤에도 관계 도구를 유지한다면(목업은 선택 도구로 돌아감) 제품 결함 후보 — 재현해 보고만.

## 재리뷰 1(gpt-6.2-sol medium, c4a81b06...d8334df9) — 통과

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

`c4a81b06...d8334df9` 재리뷰에서 이전 높음 2건이 해결됐습니다.

- `asDrawn`과 공동 편집 직접 쓰기를 제거했습니다. 표준 맞추기 시험은 모델 화면에서 용어를 선택하지 않고 이름을 입력한 뒤 `T-HAVE` 판정을 확인합니다. `MD-51`은 미등록 이름을 먼저 가져오고 사전 승인 후 `T-HAVE`로 바뀌는 것을 확인합니다. [req-g6b16-c.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/e2e/behaviors/req-g6b16-c.spec.ts:118)
- `LG-R04`는 `#relmenu`에서 `1:N 비식별`을 명시적으로 선택하고 관계 도구가 활성화된 상태에서 부모와 자식을 클릭합니다. 기존 FK·관계선·토스트 단언도 유지했습니다. [req-g6b16-b.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/e2e/behaviors/req-g6b16-b.spec.ts:308)

기존 동작 단언의 약화는 없었고, 두 파일의 추적 태그가 붙은 테스트 선언 37개가 모두 일치했습니다. `git diff --check`는 통과했습니다. E2E 재실행은 생략했으며, 작업자 보고는 b 파일 15건 통과, c 파일 21건 통과와 기존 `R-20` `fixme` 1건 건너뜀입니다.
- 조정자 판정: 통과 → 병합. Esc 결함 후보는 F-1748(402).
