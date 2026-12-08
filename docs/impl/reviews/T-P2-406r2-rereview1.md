치명 2 · 높음 2 · 중간 1 · 낮음 0

T-P2-406r2 재리뷰 1 · `e46cacf...fa42d3c` · outcome `failed`

- **01 안 고침** — 원래 `Z → C → Z` 사례와 R5-01 세 건의 기대값은 새 규칙에 맞습니다. R2-01은 순변경 0에서도 쓰기가 시작되므로 `put`을 지연시키고, R3~R4의 부분 ACK 및 삭제 순서 단언도 유지합니다. R4-01의 최초 보관 1건은 당시 순변경 수와 일치합니다. 두 스냅샷에서 모두 사라진 항목은 여전히 보관되지 않습니다. [복구 단위 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/test/model-recover-units.test.ts:453)
- **02 안 고침** — `min(toSeq, ackSeq)`와 ACK가 없을 때의 `42 → 0` 기대값은 D-065와 일치합니다. 복원 요청은 비교를 열었을 때보다 늦게 받은 ACK를 사용할 수 있습니다. [D-065](/D:/project/DBModeler/docs/impl/decisions/D-065-p2-406r2-baseseq.md)
- **03 고침 확인** — `attrs`가 없는 참조 엔터티를 서버와 같은 기본값으로 정규화하고, 비교 행까지 단언합니다. [포트 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/test/model-history-port.test.ts:94)
- **04 안 고침** — 고른 항목 경로에서 그대로인 행의 수동 해제를 유지합니다. 같은 필드의 값이 달라진 경우와 전체 되돌리기에서 409가 발생한 경우가 남습니다.
- **05 고침 확인** — `idempotency_in_progress`는 같은 본문의 키를 유지하고, `idempotency_key_reused`는 키를 폐기합니다. 두 갈래 모두 단언이 있습니다. [포트 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/test/model-history-port.test.ts:183)
- **06 고침 확인** — 직렬 설정을 해제하고 공통 준비를 `beforeAll`로 옮겼습니다. 목록과 복원 시험은 각자 모델을 엽니다. [E2E 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/e2e/behaviors/model-history.spec.ts:138)

**[TP2406r2-R1-01] 치명 · [keep.ts:110](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/recover/keep.ts:110)**  
문제 — 엔터티를 추가하고 ACK 전에 삭제한 뒤 닫으면, 기준본과 화면의 살아 있는 항목 목록에 모두 없어서 `touched`가 비고 사본을 쓰지 않습니다. 서버에 추가만 저장되면 삭제 의도를 복구할 수 없습니다.  
근거 — 수정 1의 01은 미확인 편집이 있으면 순변경과 무관하게 보관하도록 요구합니다. 비교도 두 스냅샷의 키만 순회합니다. [수정 지시서](/D:/project/DBModeler/docs/impl/specs/T-P2-406r2-fix1.md:7) · [compare.ts:100](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/recover/compare.ts:100)  
제안 — 기준본과 화면에 없는 항목도 변경 키를 보존하고, 서버에만 남은 경우 삭제 행을 표시하는 시험을 추가합니다.

**[TP2406r2-R1-02] 치명 · [WorkPanel.tsx:113](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/panel/WorkPanel.tsx:113)**  
문제 — HTTP `toSeq=42`, 비교 시점 `ackSeq=40`에서 순번 41의 동료 엔터티가 창에 없더라도, 확인 중 ACK 42를 받으면 전체 되돌리기가 `baseSeq=42`를 보냅니다. 서버는 42 이후만 검사하므로 확인 창에 없던 엔터티도 지운 항목으로 보낼 수 있습니다.  
근거 — D-065가 막으려는 확인 결과와 기준 순번의 불일치입니다. [D-065](/D:/project/DBModeler/docs/impl/decisions/D-065-p2-406r2-baseseq.md) · [tx.ts:117](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/collab/src/batch/tx.ts:117)  
제안 — 비교 행을 만들 때 `min(toSeq, ackSeq)`를 함께 저장하고, 그 비교에서 보내는 요청에 사용합니다.

**[TP2406r2-R1-03] 높음 · [checkpointPort.ts:158](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/history/checkpointPort.ts:158)**  
문제 — 재비교는 필드 이름만 대조해 설명값이 `B → C`로 바뀌어도 기존 선택을 이어받습니다. 전체 되돌리기에서 409가 오면 비교 창의 이전 선택을 넘기지 않아 그대로인 수동 해제도 사라집니다.  
근거 — 목업은 이전 선택을 전체 되돌리기에서도 전달하고, 비교 설명에 표시된 값이 달라지면 해당 행과 종속 행의 선택을 다시 계산합니다. [model.html:2535](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/docs/ux/mockups/model.html:2535) · [model.html:2569](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/docs/ux/mockups/model.html:2569)  
제안 — 값까지 대조하고, 전체 되돌리기 재비교에도 기존 체크 상태를 전달합니다.

**[TP2406r2-R1-04] 높음 · [RecoverBand.tsx:201](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/recover/RecoverBand.tsx:201)**  
문제 — 순변경 0인 사본을 [버리기] 뒤 [되살리기]로 복원할 때 `touched`가 빠집니다. 저장소가 빈 사본으로 판단해 복원에 실패합니다.  
근거 — 목업의 [되살리기]는 삭제한 사본 전체를 복원합니다. [model.html:2279](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/docs/ux/mockups/model.html:2279) · [store.ts:213](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/recover/store.ts:213)  
제안 — 되살릴 때 `touched`도 전달하고, 순변경 0인 사본이 다시 비교에 나타나는지 단언합니다.

**[TP2406r2-R1-05] 중간 · 후속 후보 · [keep.ts:243](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/recover/keep.ts:243)**  
문제 — 부분 ACK로 확인된 항목도 다른 편집의 ACK가 남아 있으면 `touched`에 남습니다. 이후 동료가 확인된 항목을 고치면 복구 비교에 되돌릴 후보로 표시될 수 있습니다.  
근거 — 복구 비교는 사본에 담긴 미확인 편집을 항목 단위로 보여야 합니다. [흐름 §5.6.1](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/docs/ux/02-flows.md:424)  
제안 — ACK 이후 아직 확인되지 않은 편집의 키만 `touched`에 남깁니다.

`git diff --check e46cacf...fa42d3c` 종료 코드 0. 읽기 전용으로 검토했으며 시험은 실행하지 않았습니다.