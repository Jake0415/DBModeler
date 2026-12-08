치명 2 · 높음 2 · 중간 0 · 낮음 0

**결과 `failed`** · T-P2-604f 재리뷰 1 · `1b0653c...291c4e5`

- **TP2604f-01 · 안 고침 (높음)** — `review-hidden`이 별도 신호로 처리되고, 목록을 기다리는 동안 캔버스를 비우고 공동 편집 세션을 닫는 경로를 확인했습니다. 다만 목록 조회가 성공한 뒤 마지막 확정본 사본 조회가 503이면, 빈 사본 판정을 성공으로 캐시해 자동 재시도가 멈춥니다. 수정 1 지시서의 BH-model-008 기준대로 사본 조회도 일시 오류에서 재시도해야 합니다. [useSnapView.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/web/src/pages/model-confirm/useSnapView.ts:28)
- **TP2604f-02 · 안 고침 (치명)** — 거부된 세션의 새 복구 저장은 중단합니다. 기존 사본 삭제는 앞선 쓰기를 기다리고, `del()`이 `false`를 반환해도 그대로 끝납니다. 그 사이 새 조회 전용 편집기의 복구 UI가 사본을 읽어 비교 상태에 보관할 수 있습니다. 수정 1 지시서 §02에 따라 거부 즉시 복구 사본 읽기를 차단하고 삭제 성공을 확인해야 합니다. [keep.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/web/src/pages/model/recover/keep.ts:252) · [RecoverBand.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/web/src/pages/model/recover/RecoverBand.tsx:90)
- **TP2604f-03 · 고침 확인** — 정적 검토에서 해당 영역의 사본·결재 상세 요청을 취소하고 캐시를 제거하며, 새 목록을 받을 때까지 재조회를 막는 경로를 확인했습니다. 늦게 도착한 사본 응답을 다루는 회귀 테스트도 추가됐습니다. [hiddenGate.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/web/src/pages/model-confirm/hiddenGate.ts:22)
- **TP2604f-04 · 안 고침 (높음)** — `approvalsGet`의 404 판정은 유지됩니다. 확정본 `docId`는 가장 먼저 끝난 `done` 문서를 고르지만, 0009 이전 자료는 같은 버전의 여러 문서를 한 사본에 연결하므로 완료 순서만으로 실제 확정 문서를 입증할 수 없습니다. 추가 시험도 실제 확정 문서보다 늦게 끝난 문서만 다룹니다. D-063에 맞춰 확정 전이와 연결된 문서를 식별할 근거가 필요합니다. [visible-doc.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/api/src/model-versions/visible-doc.ts:39) · [0009_snapshots_exports.sql](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/packages/db/migrations/0009_snapshots_exports.sql:114)

**[TP2604f-R1-01] 치명 · `apps/web/src/pages/model/recover/keep.ts:263`**  
문제 — 같은 사용자·영역·버전의 복구 사본을 일괄 삭제해 서버에 저장되지 않은 사용자 편집을 잃을 수 있습니다.  
근거 — `model.edit`와 결재 중 열람 권한은 별개입니다. 다른 모델러가 확정을 신청하기 전에 공동 편집자가 오프라인에서 보관한 변경도 삭제 대상입니다. T-P2-406r의 Q-S2는 복구 사본을 30일 또는 해당 버전이 확정될 때까지 보관하도록 합니다.  
제안 — 거부 시 제출본이 포함된 사본의 열람을 차단하고, 사용자 고유의 미저장 변경을 보존할 수 있도록 정리 범위를 조정하세요. [keep.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/apps/web/src/pages/model/recover/keep.ts:263) · [T-P2-406r.md](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-604f/docs/impl/specs/T-P2-406r.md:4)

읽기 전용으로 검토했습니다. `git diff --check 1b0653c...291c4e5`는 종료 코드 0이었으며, 테스트는 실행하지 않았습니다.