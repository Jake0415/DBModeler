치명 0 · 높음 4 · 중간 0 · 낮음 0

`877b23e9` 재리뷰 1 · outcome `failed` · 참고 0건

- **01 안 고쳐짐.** 이름·속성·관계 값을 바꾸는 편집은 감지하지만, 삭제만 포함된 공동 편집은 놓칩니다. [workRules.ts:116](apps/web/src/pages/model/workRules.ts:116)
- **02 안 고쳐짐.** 포커스 복귀와 화면 표시 전환에서 영역을 다시 읽고 진행 중 요청을 공유합니다. 조회 결과를 적용하는 별도 경로가 최신 리비전을 덮을 수 있습니다. [ModelPage.tsx:378](apps/web/src/pages/model/ModelPage.tsx:378)
- **03 고쳐짐.** 실제 `state.lock`을 버튼 판정에 넘겨 네 가지 세션 잠금에서 `#work-done`을 숨깁니다. 편집 가능한 상태로 새 세션을 열면 다시 표시됩니다. [ModelPage.tsx:1251](apps/web/src/pages/model/ModelPage.tsx:1251) · [model-work.test.ts:265](apps/web/test/model-work.test.ts:265)

**[TPG6F12C-R1-01] 높음 · 삭제만 포함된 편집 뒤에도 완료 PUT 전송**  
근거 — 다른 편집자가 방금 추가한 속성을 실행 취소하면 Yjs 삭제 정보만 바뀝니다. 엔터티 수와 상태 벡터가 그대로여서, 이미 열어 둔 완료 창에서 확인하면 F3-06의 리비전 검사를 통과합니다. 삭제도 반영하는 문서 리비전을 사용하고 PUT 0회를 검증해야 합니다. [workRules.ts:116](apps/web/src/pages/model/workRules.ts:116) · [ModelPage.tsx:1485](apps/web/src/pages/model/ModelPage.tsx:1485) · [목업 F3-06](docs/ux/mockups/model.html:342)

**[TPG6F12C-R1-02] 높음(회귀) · 늦게 도착한 영역 응답이 최신 작성 상태를 덮음**  
근거 — 캐시가 rev 1인 상태에서 포커스 GET이 rev 2를 읽고, 그 응답보다 먼저 작업 상태 PUT의 rev 3이 화면에 반영되면, GET 처리의 비교는 rev 2를 거릅니다. 하지만 `workKey` 효과가 갱신된 영역 속성에서 rev 2를 그대로 적용합니다. 같은 버전의 작성 상태를 적용하는 두 경로에 동일한 리비전 비교가 필요합니다. [ModelPage.tsx:378](apps/web/src/pages/model/ModelPage.tsx:378) · [ModelPage.tsx:404](apps/web/src/pages/model/ModelPage.tsx:404)

**[TPG6F12C-R1-03] 높음(회귀) · 조회 중 이미 입력한 값이 확정 시 사라짐**  
근거 — 엔터티 이름을 입력한 뒤 다른 창에 갔다가 돌아와 GET 응답 전에 Enter를 누르면, 입력기가 닫힌 뒤 가드가 저장을 막습니다. 서버가 계속 ‘작업 중’이어도 입력값을 다시 작성해야 합니다. 목업의 `workAsk`는 ‘작업 완료’일 때 편집 시작을 막습니다. 조회가 끝날 때까지 확정할 값을 보존해야 합니다. [ModelPage.tsx:458](apps/web/src/pages/model/ModelPage.tsx:458) · [ModelPage.tsx:883](apps/web/src/pages/model/ModelPage.tsx:883) · [목업 workAsk](docs/ux/mockups/model.html:326)

**[TPG6F12C-R1-04] 높음(회귀) · 백그라운드 재조회 실패로 편집 화면 종료**  
근거 — 포커스 GET이 네트워크 오류나 403으로 실패하면 영역 쿼리의 오류가 상위 화면으로 전달되어 편집기를 내립니다. `finally`에서 대기 표시를 해제해도 네트워크 오류는 재시도가 성공해야 편집 화면으로 돌아오며, 범위 거부 403은 접근 제한 화면으로 이동합니다. 일시적 조회 실패에서도 열린 편집 세션을 유지해야 합니다. [ModelPage.tsx:111](apps/web/src/pages/model/ModelPage.tsx:111) · [ModelPage.tsx:398](apps/web/src/pages/model/ModelPage.tsx:398) · [AreaHead.tsx:38](apps/web/src/pages/ddl/AreaHead.tsx:38)

접속·인식 정보는 별도 awareness 채널을 사용합니다. 문서에 저장되는 위치 변경은 목업 `myRev`의 저장 범위에도 포함됩니다. 포커스·표시 이벤트는 요청이 진행 중일 때 합쳐지고, 완료 후 복귀하면 영역 GET이 다시 발생합니다. [hocusPort.ts:126](apps/web/src/pages/model/collab/hocusPort.ts:126) · [목업 저장](docs/ux/mockups/model.html:412)

`git diff --check` 통과. 기존 끌기·미리보기·문맥 캐시·편집 시작 시험 파일은 이 커밋에서 변경되지 않았습니다. 모델 관련 시험 834건 통과는 수정 커밋의 보고이며, 이번 재리뷰에서는 시험을 실행하지 않았습니다.