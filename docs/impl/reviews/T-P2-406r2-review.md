치명 2 · 높음 4 · 중간 1 · 낮음 0

T-P2-406r2 `6a42e83...e46cacf` · outcome `failed`

**[TP2406r2-01] 치명 · [keep.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/recover/keep.ts:132)**  
문제 — `Z → A`를 보관한 뒤 삭제 중 `Z → C → Z`를 편집하고 첫 `Z`만 ACK된 상태에서 닫으면, 현재 기준본과 사본의 기준본이 모두 `Z`라 두 캡처 모두 순변경 0으로 끝납니다. 서버에 `C`까지만 반영되면 마지막 `Z`를 복구할 사본이 없습니다.  
근거 — F-611의 삭제 중 닫기 보관 요건과 저장 규칙 3. [흐름 §5.6.1](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/docs/ux/02-flows.md:422)  
제안 — 마지막 값이 이전 사본의 기준값과 같아도 미확인 되돌림 의도를 저장하고, 서버가 `C`에서 멈춘 경우 복구 비교에 `Z`가 나오는지 검증합니다.

**[TP2406r2-02] 치명 · [WorkPanel.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/panel/WorkPanel.tsx:100)**  
문제 — 비교는 브라우저의 Y.Doc으로 만들고 `baseSeq`는 별도 HTTP 응답의 `toSeq`를 보냅니다. 동료가 추가한 엔터티의 저장 순번을 HTTP가 먼저 읽고 브라우저가 아직 그 엔터티를 받지 못했다면, 전체 되돌리기는 확인 창에 없던 엔터티까지 지울 수 있습니다. 서버는 `baseSeq` 이후만 검사하므로 이 변경을 걸러내지 못합니다.  
근거 — 비교 당시 상태를 기준으로 적용하는 동료 편집 보호 규칙과 서버의 순번 검사. [설계 §13.1](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/docs/arch/01-backend-architecture-v1.md:316) · [tx.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/collab/src/batch/tx.ts:117)  
제안 — 비교 문서와 기준 순번을 같은 서버 상태에 맞추고, 두 값의 일치를 확인한 뒤 되돌리기를 허용합니다.

**[TP2406r2-03] 높음 · [apiCheckpointPort.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/history/apiCheckpointPort.ts:63)**  
문제 — 확정본의 원시 본문을 `Snapshot`으로 단언합니다. 서버가 지원하는 `submissionOf` 형식에서 참조 엔터티는 `attrs`가 생략되므로, 웹의 `checkpointDiff`는 `e.attrs`를 순회하다 실패합니다.  
근거 — D-053 ③과 서버의 확정본 정규화. [snapshot-hash.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/packages/rules/src/snapshot-hash.ts:70) · [doc-ctl.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/collab/src/doc-ctl.ts:970)  
제안 — 확정본도 서버와 같은 규칙으로 정규화하고, `attrs`가 생략된 참조 엔터티를 계약 시험에 넣습니다.

**[TP2406r2-04] 높음 · [WorkPanel.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/panel/WorkPanel.tsx:110)**  
문제 — `RESTORE_PLAN_CHANGED` 뒤 비교 창을 다시 열면서 모든 선택을 `defaultPick`으로 초기화합니다. 사용자가 직접 해제한 행도 그 행의 비교 결과가 그대로인 경우 다시 선택되어, 다음 요청에 포함될 수 있습니다.  
근거 — 목업 `cpCompare`는 달라진 행과 그 종속 행의 선택을 다시 계산하고, 비교 결과가 그대로인 행의 선택은 유지합니다. [model.html](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/docs/ux/mockups/model.html:2535)  
제안 — 재비교 때 이전 선택을 이어받고, 그대로인 행의 수동 해제가 다음 요청에도 유지되는지 단언합니다.

**[TP2406r2-05] 높음 · [apiCheckpointPort.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/history/apiCheckpointPort.ts:124)**  
문제 — 409 `CONFLICT_DUPLICATE`의 `idempotency_in_progress`도 결과 확정으로 처리해 키를 버립니다. 앞 요청이 아직 처리 중인데 같은 본문을 재시도하면 새 키가 발급되어 같은 묶음으로 재응답받는 계약이 깨집니다.  
근거 — API는 처리 중인 요청과 같은 키의 다른 본문을 `detail.reason`으로 구분합니다. [idempotency.interceptor.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/api/src/common/idempotency.interceptor.ts:23)  
제안 — 처리 중인 요청의 키를 유지하고, 두 `detail.reason`을 구분하는 재시도 시험을 추가합니다.

**[TP2406r2-06] 높음 · [model-history.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/e2e/behaviors/model-history.spec.ts:135)**  
문제 — 실제 API 목록과 복원 POST 단언은 있습니다. 현재 기본 설정에는 시험이 요구하는 collab 환경 변수 세 개가 없어 첫 시험이 준비 단계에서 실패하고, 직렬 설정으로 두 번째 복원 시험은 건너뜁니다.  
근거 — 지시서의 G1 E2E 명령과 시험 계획 §2. [T-P2-406r2.md](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/docs/impl/specs/T-P2-406r2.md) · [03-test-plan.md](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/docs/impl/03-test-plan.md:42)  
제안 — 표준 E2E 실행에서 collab을 준비하고, 목록과 복원 경로가 각각 실행되도록 공통 준비를 시험 본문 밖으로 옮깁니다.

**[TP2406r2-07] 중간 · [apiCheckpointPort.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/apps/web/src/pages/model/history/apiCheckpointPort.ts:51)**  
문제 — 일시 고정인 `CONFLICT_FROZEN`에 결재 신청을 회수하라는 문구를 표시합니다. `CONFLICT_STATE`의 `collab_apply_pending`도 확정본으로 표시합니다.  
근거 — 계약은 `LOCK_HELD`, 고정 중, 확정 상태를 구분합니다. [계약 조각](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r2/packages/api-client/contract/fragments/model-checkpoints.openapi.json:989)  
제안 — 코드와 `detail.reason`에 맞춰 안내하고, 고정 중에는 잠시 후 재시도하도록 표시합니다.

R5-01 원문의 `B → C → B` 순서에서는 삭제 뒤 보조 쓰기가 예약됩니다. `droppedBase`는 `covered()`에 관여하지 않고, 이동 시험은 서버 확인이 없으면 이동을 보류하는지 단언합니다. 포트 설치와 미설치 시 탭 숨김, 100건씩 최대 10페이지, `model.view` 조회 경로, BH-523의 흐린 버튼과 이유도 확인했습니다. `git diff --check`는 종료 코드 0이었고, 시험은 실행하지 않았습니다.