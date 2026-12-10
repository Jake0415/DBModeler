# T-P3-022 리뷰 (gpt-6.2-sol · medium, 대상 46a750fc)

치명 0 · 높음 2 · 중간 4 · 낮음 2

- **TP3022-01 높음 · F-628** — 저장 실패 때 만든 `state.held`가 부분 ACK 뒤에도 남아, 이미 저장된 항목이 복구 후보에 계속 포함됩니다. F-628은 미확인 항목만 남길 것을 요구합니다. `touched`를 최신 ACK 기준으로 계산하고, 두 편집 중 하나만 ACK된 뒤 다시 연결이 끊기는 경로를 실제 세션으로 검증하세요. [keep.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/src/pages/model/recover/keep.ts:144) · [session.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/src/pages/model/collab/session.ts:812)
- **TP3022-02 높음 · F-860** — 지시서가 배정한 모델 진행 띠, 단계, ④ 주 버튼에 대한 수정과 회귀 검증이 빠졌습니다. 표준 판정이 `building`이면 현재 구현은 띠 전체를 숨깁니다. BH-model-472와 S-18의 가져오기 직후 진입부터 ④까지 대조해 차이를 수정하고 검증하세요. [ModelFlowBand.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/src/pages/model/ModelFlowBand.tsx:96) · [s18-first-standardize.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/e2e/scenarios/s18-first-standardize.spec.ts:343)
- **TP3022-03 중간 · F-744** — 재시도가 시스템 응답 전에 후보 인덱스를 초기화하고, 응답 뒤에는 기존 404 시스템에 묶인 `areas.refetch()`를 호출합니다. D-080의 순서대로 새 목록을 받은 뒤 후보를 다시 고르고, 삭제된 시스템이 목록에서 실제로 빠지는 시험을 추가하세요. `AreaHead` 변경은 이 호출에만 쓰이며, T-P3-018의 `StandardizePage` 변경과 겹치는 줄은 없지만 작업 지시서의 쓰기 범위 예외는 확인이 필요합니다. [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/src/pages/standardize/StandardizePage.tsx:132)
- **TP3022-04 중간 · F-747** — 토스트는 기존 버튼을 다시 누르라고 하지만 영역 재조회가 500이면 `ModelPage`가 그 버튼을 공통 오류 화면으로 교체합니다. `SessionProbe`는 이름만 계산해 실제 세션 열기와 재시도 결과를 확인하지 못합니다. 화면의 [다시 시도]에 맞춰 안내하고, 성공 시 실제 `port.open`이 새 버전을 여는지 확인하세요. [ConfirmButton.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/src/pages/model-confirm/ConfirmButton.tsx:79) · [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/src/pages/model/ModelPage.tsx:128) · [model-confirm-next.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/test/model-confirm-next.test.ts:56)
- **TP3022-05 중간 · F-567·569** — 가짜 서버는 뒤에 쌓인 쓰기를 전부 한 배치로 잡고, 중복 일반 갱신에도 저장 순번을 올립니다. 실제 서버는 일반 갱신을 500개에서 끊고 내용이 이미 있으면 ACK만 넣습니다. 두 경계를 맞추고 각 ACK의 `n`과 `seq`를 검증하세요. 기존 시험 네 곳의 변경은 첫 배치 경계에 맞춘 조정이며 단언 삭제는 없었습니다. [collabFake.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/test/collabFake.ts:208) · [doc-ctl.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/collab/src/doc-ctl.ts:658) · [server.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/collab/src/server.ts:500)
- **TP3022-06 중간 · F-609** — 새 시험은 POST 요청과 기존 머리 문구만 기다립니다. 응답이 처리되기 전에도 마지막 단언을 만족하며 검증 패널을 열지 않습니다. 422 처리 토스트를 기다린 뒤 패널을 열어 이전 리비전의 항목이 없는지 확인하세요. [model-confirm-wire.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/test/model-confirm-wire.test.ts:213)
- **TP3022-07 낮음 · F-665** — `data-sys`가 활성화하는 기존 숨김 규칙은 목업과 일치합니다. 다만 S-05의 `.first()`는 CSS로 숨긴 영역 미니맵도 잡고, 드래그 실패는 기록으로 끝납니다. `#sys-mini`가 그려진 뒤 보이는 범위의 이동을 단언하세요. [model.css](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/src/styles/model.css:127) · [s05-co-edit.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/e2e/scenarios/s05-co-edit.spec.ts:592)
- **TP3022-08 낮음 · F-631** — 보관값은 NFC로 정규화하지만 행 서명의 `r.name`은 원문입니다. 지운 관계의 살아 있는 끝점 이름이 NFC↔NFD로만 바뀌어도 `W:` 행 선택이 풀릴 수 있습니다. 표시 이름도 서명에 넣기 전에 정규화하세요. [checkpointPort.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/src/pages/model/history/checkpointPort.ts:209) · [checkpoint-restore.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/packages/model-doc/src/checkpoint-restore.ts:165)


### 조정자 판정
- TP3022-01(높음, F-628 회복 후보에 저장된 항목이 남음) → 수정 1.
- TP3022-02(높음, F-860 띠): 작업자가 재현 못 함 — 범위 축소 결정으로 T-P3-015로 옮김(F-925). 막지 않음.
- 03 ~ 06(중간) → F-927 ~ F-930, 07 · 08(낮음) → F-931 · F-932. StandardizePage · AreaHead 범위 밖 변경은 018과 겹치는 줄이 없어 받아들임.

### 조정자 판정
- TP3022-01 막음 → 수정 1(07be14be) · 재리뷰 1 진행. TP3022-02(F-860 ③ 띠) → 범위 축소 T-P3-015(F-925). 03 ~ 06 → F-927 ~ F-930, 07 · 08 → F-931 · F-932.

## 재리뷰 1 (gpt-6.2-sol · medium, 46a750fc..07be14be)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- **TP3022-01(F-628) 고쳐짐.** 부분 ACK를 `base`에 반영한 뒤 미확인 편집이 남아 있는 활성 세션의 `held`를 다시 계산합니다. 정상 저장 완료 시에는 `held`를 비웁니다. 끊김·재연결·`rate-limited` 재시도 경로에서 이번 수정으로 인한 미확인 편집 유실은 정적 검토에서 발견하지 못했습니다. [session.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/src/pages/model/collab/session.ts:629)
- 새 시험은 실제 `createSession`을 사용하며, `e-cust`만 ACK된 뒤 끊기기 전과 후 모두 복구 후보에 `e-ord`만 남는지 확인합니다. [model-recover-session.test.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/test/model-recover-session.test.ts:28)
- **followup 후보 TP3022-R1-01.** 기존 잠금 분기에서는 마지막 ACK가 와도 `held`가 남을 수 있습니다. 이때 `keepSource()`는 `null`을 반환합니다. 잠금 상태에서 `unsaved === 0`일 때도 `held` 정리가 필요한지 확인할 수 있습니다. [session.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-022/apps/web/src/pages/model/collab/session.ts:477)
- 결과 `succeeded`. 지정 diff와 관련 코드만 읽었으며 시험은 실행하지 않았습니다.

### 조정자 판정
- 통과 → 병합. R1-01 → F-939.
