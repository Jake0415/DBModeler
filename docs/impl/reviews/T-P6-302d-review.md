# T-P6-302d 리뷰

## 리뷰 1 — gpt-6.2-sol · medium · 535834df(범위 8d128899..535834df) · 2026-12-18

치명 0 · 높음 0 · 중간 1 · 낮음 0

**[TP6302d-01] 중간 · `apps/web/test/model-grid-page.test.ts:531` · 경로별 서명 예외 시험 누락**

- **문제** T-P6-302d 지시서 3항은 세 입력 경로 각각에서 서명 누락과 형식 오류를 확인하도록 한다. 사전 탭 고르기는 누락만 시험한다. 자동완성은 새 속성에서 누락만, 기존 속성 재연결에서 형식 오류만 시험한다. 또한 `liveItems()`는 유효한 서명만 내보내므로 `sig === undefined` 단언으로는 Y 문서의 키가 실제로 삭제됐는지 확인할 수 없다.
- **고칠 방향** 빠진 입력을 기존 시험에 추가하고, 서명이 없어야 하는 경우에는 Y 속성 맵에서 `has('sig') === false`를 확인한다. 기존 서명이 있는 속성의 이름과 물리명만 편집했을 때 `term`과 `sig`가 유지되는 단언도 추가한다. [사전 탭 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/test/model-grid-page.test.ts:531) · [자동완성 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/test/model-page.test.ts:1833)

`8d128899..535834df`에서 세 경로 모두 FE 해시 계산 없이 API가 준 유효한 서명을 저장한다. 다른 용어로 재연결하면 새 서명으로 교체하고, 서명이 없거나 형식이 틀리면 `null` 패치로 이전 키를 삭제한다. 이름과 물리명만 편집하는 패치에는 `sig`가 없다. 웹 `AttrPatch`는 `model-doc`의 `sig` 타입을 참조한다.

추가 시험 7건 중 6건은 실제 Y 문서 결과를 읽고, 1건은 `dictSig` 반환값을 직접 확인한다. 시험은 실행하지 않았다. 제공된 줄 커버리지는 ModelPage 84.7%, edits 93.75%, dictModel 100%다.

### 조정자 판정
- 통과(막는 실패 없음). TP6302d-01 중간 → F-1876. 병합은 302c 리뷰 뒤 함께(끌어 놓기 → 문서 sig E2E 확인).
