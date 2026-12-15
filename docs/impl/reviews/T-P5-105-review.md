# T-P5-105 리뷰 기록 — 옮기기 창 · 참조 가져오기 · 자동 배치

## 리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 383112a0

치명 0 · 높음 10 · 중간 0 · 낮음 0

**[TP5105-01] 높음 · [MoveEntityDialog.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/model/move/MoveEntityDialog.tsx:126)** · 계획을 다시 읽는 중에도 [취소]와 Esc가 창을 닫습니다. 닫힌 뒤 요청이 재개되면 실제 이동이 실행됩니다. POST 전에는 취소 시 요청을 중단하고, 전송 후에는 결과가 확인될 때까지 취소를 비활성화하세요. 근거 BH-model-425, `model.html` 3460–3465.

**[TP5105-02] 높음 · [MoveEntityDialog.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/model/move/MoveEntityDialog.tsx:63)** · 영향 목록을 읽기 전에 [옮기기]가 활성화되고, 대상을 바꾼 뒤 조회가 지연되거나 실패하면 이전 대상의 영향이 남습니다. 현재 대상의 영향 목록이 준비될 때까지 실행을 막고 조회 실패 이유를 표시하세요. 근거 BH-model-419, `model.html` 3444–3454.

**[TP5105-03] 높음 · [movePort.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/model/move/movePort.ts:79)** · 이동 결과에서 `refsFollowed`가 표시되지 않습니다. BH-model-422 E2E도 빈 대상으로 이동하므로 대상 참조의 실체 전환, 편집 중 참조의 원본 변경, 잠긴 참조의 다음 버전 안내를 확인하지 못합니다. 두 참조 결과를 표시하고 세 상태를 실제 collab 문서와 화면에서 단언하세요. 근거 T-P5-105 지시서 17행, 이동 계약 X-03.

**[TP5105-04] 높음 · [model-p3cov.spec.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/e2e/behaviors/model-p3cov.spec.ts:1112)** · ‘FK → 일반 속성’ 단언은 속성 이름이 남았는지만 확인합니다. FK가 유지돼도 통과합니다. 관계에 묶이지 않은 일반 속성으로 남았는지 서버 문서에서 확인하세요. 근거 BH-model-422, 이동 계약 X-02.

**[TP5105-05] 높음 · [movePort.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/model/move/movePort.ts:46)** · `detail.msg`가 없는 `FORBIDDEN`·`FORBIDDEN_SCOPE`가 원본 저장 실패로 표시됩니다. 권한 거절 이유를 안내하고, 실제 API 403과 이유, 편집 역할에 따른 숨김과 작업 상태에 따른 비활성을 E2E에서 확인하세요. 현행 BH-model-421 E2E는 결재 중 상태만 확인합니다. 근거 T-P5-105 지시서 21행, 이동 계약 255행.

**[TP5105-06] 높음 · [refImport.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/model/refs/refImport.ts:59)** · 사용자 보기에 이미 배치된 참조를 다시 놓아도 `placeHere`로 들어가 ‘이미 참조하고 있습니다’ 안내와 위치 맞춤을 건너뜁니다. 해당 보기에 없는 참조만 배치하고, 통합 보기의 드롭 좌표는 배치 경로에서 한 번만 변환하세요. 두 분기를 E2E에서 확인하세요. 근거 BH-model-398, `model.html` 3392행.

**[TP5105-07] 높음 · [objTreeRows.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/shell/objTreeRows.ts:480)** · 원본에 확정본이 없어도 ‘지금 영역에 참조 추가’가 활성화됩니다. BH-model-415 E2E도 활성 항목을 누른 뒤의 토스트를 기대합니다. 메뉴를 열 때 원본 확정 여부를 반영하고 `aria-disabled`와 이유를 단언하세요. 근거 `assets/app.js` 3356–3361행.

**[TP5105-08] 높음 · [model-p3cov.spec.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/e2e/behaviors/model-p3cov.spec.ts:841)** · BH-model-111 시험은 BH-model-110이 만든 참조에 의존하고 배지만 확인합니다. 중복 가져오기를 거절할 때 요구되는 토스트는 사용자 경로에서 검증되지 않습니다. 시험에서 중복 상태를 직접 준비하고, 중복 시도 시 두 경우의 안내와 서버 문서 유지 여부를 확인하세요. 근거 BH-model-111, `model.html` 1954행.

**[TP5105-09] 높음 · [ModelPage.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/model/ModelPage.tsx:676)** · 자동 배치는 현재 보기에 그려진 엔터티 전체를 대상으로 삼습니다. 선택 영역만 배치하는 동작이 없고, DG-R02 E2E도 전체 배치만 검증합니다. 선택 영역 적용을 연결하고 선택 밖 좌표 유지와 Ctrl+Z 한 단계 복원을 확인하세요. 근거 T-P5-105 지시서 19행, DG-R02.

**[TP5105-10] 높음 · [ModelPage.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/model/ModelPage.tsx:698)** · 통합 보기에서 자동 배치가 끝나도 ‘논리 배치에 저장(물리 배치는 그대로)’ 안내가 빠집니다. 통합 보기에서 해당 문구를 표시하고, 논리 좌표 반영과 물리 좌표 유지 여부를 E2E에서 확인하세요. 근거 BH-model-106, `model.html` 2363행.

`383112a0`의 지정 diff를 읽기 전용으로 검토했습니다. 기존 `model-grid-page`, `model-grid-units`, `model-tree` 변경에서 유지해야 할 단언이 약해진 곳은 확인하지 못했습니다. E2E는 재실행하지 않았습니다.

판정(조정자): 막는 실패 9(TP5105-01 ~ 08 · 10) → 수정 1([T-P5-105-fix1](../specs/T-P5-105-fix1.md), opus-5-5 medium). TP5105-09(선택 영역만 자동 배치)는 목업(model.html 2351 ~ 2363)에 선택 영역 배치가 없어 막는 실패 아님(목업 = 사양) → F-1652.

## 재리뷰 1 (2026-12-15, gpt-6.2-sol · medium, 커밋 a851fcc4)

치명 0 · 높음 2 · 중간 1 · 낮음 0

- **[TP5105-01] 높음 · 안 고쳐짐** · [MoveEntityDialog.tsx:93](/apps/web/src/pages/model/move/MoveEntityDialog.tsx:93) — POST는 `setBusy('post')` 직후 시작하지만, 취소 핸들러는 렌더링된 `busy`를 읽습니다. 화면에 상태가 반영되기 전에 [취소]나 Esc가 들어오면 POST가 진행 중인 채 창이 닫힐 수 있습니다. POST 직전에 동기적으로 실행 단계를 기록하고 취소 핸들러에서 그 값을 확인하세요. 근거는 BH-model-425입니다.
- **[TP5105-11] 높음 · 이번 수정의 회귀** · [useModelG.tsx:404](/apps/web/src/pages/model/views/useModelG.tsx:404) — 새 참조를 통합 보기에서 끌어 놓고 조회 응답 전에 논리 보기로 바꾸면, 저장 시점의 표기를 기준으로 좌표를 변환해 통합 보기에서 펼친 좌표가 그대로 저장됩니다. 놓을 때의 표기와 배율을 캡처해 한 번만 변환하고, 조회 중 표기를 바꾸는 경로를 검증하세요. 근거는 BH-model-395와 `model.html:3393`입니다.
- **[TP5105-12] 중간 · 후속** · [model-p3cov.spec.ts:1264](/e2e/behaviors/model-p3cov.spec.ts:1264) — BH-model-422의 대상 참조 사본에는 연결된 관계가 없어, 실체 전환 과정에서 관계가 끊겨도 시험이 통과합니다. 대상 참조에 관계를 하나 연결해 두고 이동 후 실체에 연결돼 있는지 서버 문서에서 확인하세요. 근거는 `resolution-correction-flows.md` X-03입니다.

**고쳐짐** · TP5105-02 대상별 영향 목록과 조회 실패 안내 · TP5105-03 이동 결과 안내와 세 참조 상태 단언 · TP5105-04 FK의 일반 속성 전환 단언 · TP5105-05 권한 거절 안내와 메뉴 상태 · TP5105-06 기존 참조의 보기별 배치 분기 · TP5105-07 미확정 원본 메뉴 비활성 · TP5105-08 독립된 중복 상태 검증 · TP5105-10 통합 자동 배치 안내와 논리·물리 좌표 단언.

`2ffc6094..a851fcc4`를 정적으로 검토했고 `git diff --check`를 통과했습니다. E2E는 재실행하지 않았습니다.

### 조정자 판정
- 막는 실패 2(TP5105-01 안 고쳐짐 · TP5105-11 수정 1 회귀) → 수정 2([specs/T-P5-105-fix2.md](../specs/T-P5-105-fix2.md)).
- 중간 TP5105-12 → F-1660.

## 재리뷰 2 (2026-12-15, gpt-6.2-sol · medium, 커밋 cc7d53ca)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- [TP5105-01] 고쳐짐 · `MoveEntityDialog.tsx:95` · POST 직전에 기록한 실행 단계를 [취소]와 Esc가 확인하므로 화면에 상태가 반영되기 전에도 창이 닫히지 않습니다.
- [TP5105-11] 고쳐짐 · `refImport.ts:73`, `useModelG.tsx:388` · 조회 전에 드롭 시점의 표기와 배율로 좌표를 한 번만 변환하므로 조회 중 보기를 바꿔도 저장 좌표가 유지됩니다.

`cc7d53ca`의 변경분과 회귀 시험 단언을 검토했습니다. `git diff --check`는 통과했고, 단위·E2E 시험 결과는 작업자 보고를 확인했습니다. 시험은 재실행하지 않았습니다.

### 조정자 판정
- 통과 → 병합.
