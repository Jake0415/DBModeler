치명 0 · 높음 1 · 중간 2 · 낮음 0

**[TPG6F17-01] 높음 · 편집 중 읽기 전용으로 바뀌어도 미리보기가 남습니다.** 통합 보기에서 이름 입력 칸을 연 채 서버 잠금이 걸리면 `canEdit`은 `false`가 됩니다. 그러나 `toFlow`는 열린 입력 상태를 계속 받고, 미리보기는 통합 보기 여부만 확인합니다. 작업 지시서의 `권한` 절에 따라 현재 편집 가능 여부를 미리보기 렌더링에도 적용하고, 입력 중 잠금이 걸리는 경우를 시험에 추가해야 합니다. [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f17/apps/web/src/pages/model/ModelPage.tsx:916) · [EntityNode.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f17/apps/web/src/pages/model/canvas/EntityNode.tsx:209) · [작업 지시서](/D:/project/DBModeler/docs/impl/specs/T-P2-G6F17.md:21)

**[TPG6F17-02] 중간 · 계정 전환 후 문맥 캐시를 검증하는 시험이 빠졌습니다.** 구현은 조회 키에 계정 epoch를 포함합니다. 403 시험은 같은 계정에서 입력 칸을 다시 여는 경우까지만 확인합니다. 계정 전환 뒤 새 문맥을 조회하고, 이전 계정의 문맥과 403 기록을 재사용하지 않는지 단언해야 합니다. [physPreview.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f17/apps/web/src/pages/model/dict/physPreview.tsx:48) · [model-name-preview.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f17/apps/web/test/model-name-preview.test.ts:167) · [D-056](/D:/project/DBModeler/docs/impl/decisions/D-056-p2-407f-identity-change-cache.md:11)

**[TPG6F17-03] 중간 · 메모 취소 후 다음 끌기의 정상 저장을 단언하지 않습니다.** F-714 세 시험은 모두 놓을 때 쓰기 0회를 확인합니다. 이어지는 정상 저장은 엔터티 시험 두 건에서만 확인합니다. 메모 시험에서도 같은 메모를 다시 끌어 쓰기와 저장 좌표를 확인해야 합니다. [model-canvas-g6f01.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f17/apps/web/test/model-canvas-g6f01.test.ts:1287) · [작업 지시서 6번](/D:/project/DBModeler/docs/impl/specs/T-P2-G6F17.md:19)

`942c699f`의 24개 파일은 지정된 픽스처 기본값과 `work: null`만 추가했으며 기존 기대값·단언·skip을 유지했습니다. 두 커밋은 정적으로 검토했으며 시험 실행과 RED·GREEN 재현은 수행하지 않았습니다.

**outcome `failed`**