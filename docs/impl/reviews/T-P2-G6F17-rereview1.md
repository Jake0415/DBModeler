치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**[TPG6F17-R1-01] TPG6F17-01 고쳐짐.** `ModelPage`의 `layout === 'A' && canEdit`이 엔터티와 속성 이름 미리보기를 함께 제어합니다. 노드별 판정은 제거됐고, 편집 권한이 사라지거나 Provider 밖에 있으면 `PhysPreview`가 `.pv`를 렌더링하지 않습니다. [ModelPage.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f17/apps/web/src/pages/model/ModelPage.tsx:1221) · [physPreview.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f17/apps/web/src/pages/model/dict/physPreview.tsx:62)

- 새 시험 두 건은 입력 후 예상 약어가 표시되는지 먼저 확인하고, `control.lock('stale-tab')`으로 편집을 잠근 뒤 `.pv`가 사라지는지 단언합니다. 기존 10건의 기대값은 그대로이며 시험 파일에는 23줄만 추가됐습니다. [model-name-preview.test.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f17/apps/web/test/model-name-preview.test.ts:166)
- 미리보기가 꺼지면 사전 조회 훅이 호출되지 않습니다. 켜져 있을 때는 기존 조회 키와 캐시 정책을 사용합니다. 문맥을 구독하는 컴포넌트는 `PhysPreview`뿐이므로 문맥 변경이 전체 노드를 다시 그리도록 하지는 않습니다. 입력 이벤트 처리, 이름 분해, 끌기(F-714)에서 이번 수정으로 생긴 회귀는 발견하지 못했습니다.

`19567f87`의 변경 5개 파일을 정적으로 검토했고 `git diff --check`는 종료 코드 0이었습니다. 시험 실행과 렌더링 성능 측정은 수행하지 않았습니다.

**outcome `succeeded`**