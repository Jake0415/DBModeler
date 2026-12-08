치명 1 · 높음 3 · 중간 0 · 낮음 0

**막는 실패 4건 · outcome `failed`** — T-P2-406r 재리뷰 2 (`c6fae9e` 및 `b468861`의 충돌 해결)

- **R1-01 / 원래 02·05 — 안 고침.** Y.Doc `update` 순번이 삭제 표식 제거를 감지하고, 새 편집이 들어오면 `kept`를 해제합니다. 속성 입력만 대기 중인 앱 내 이동도 가로채 확정합니다. 사본 삭제 중에 들어온 편집은 최신 여부 확인을 건너뜁니다. [keep.ts](apps/web/src/pages/model/recover/keep.ts#L52) · [leave.tsx](apps/web/src/pages/model/recover/leave.tsx#L63)
- **R1-02 / 원래 04 — 고침.** 비교 행이 0개여도 사본과 서버 버전이 같고 미저장 편집이 없을 때만 자동 삭제합니다. [RecoverBand.tsx](apps/web/src/pages/model/recover/RecoverBand.tsx#L107)
- **R1-03 / 원래 06 — 안 고침.** 일반 행의 선택은 유지하지만, 관계만 지우기로 한 선택은 사라지고 바뀐 종속 행은 다시 선택될 수 있습니다. [RecoverBand.tsx](apps/web/src/pages/model/recover/RecoverBand.tsx#L168) · [CompareDialog.tsx](apps/web/src/pages/model/recover/CompareDialog.tsx#L45)
- **R1-04 / 원래 07 — 고침.** 적용 직전에 정렬된 `guardIds`를 대조해, 이미 충돌 표시가 붙은 엔터티에 관계가 추가돼도 선택을 풉니다. [RecoverBand.tsx](apps/web/src/pages/model/recover/RecoverBand.tsx#L164)
- **병합 충돌 해결 — 머리와 패널 연결 유지.** 603w 머리 버튼과 406r 작업 메뉴가 연결되어 있고, 오른쪽 패널은 603w 검사·확인 → 작업본 기록 → 기본 순서입니다. 두 기능의 띠가 함께 표시될 때는 아래 회귀가 있습니다. [ModelHead.tsx](apps/web/src/pages/model/ModelHead.tsx#L86) · [ModelPage.tsx](apps/web/src/pages/model/ModelPage.tsx#L1132)

**[TP2406r-R2-01] 치명 · [keep.ts:134](apps/web/src/pages/model/recover/keep.ts#L134)**  
문제 · 기존 사본이 있는 탭에서 서버 기준값으로 되돌린 뒤 이동하면 `flush`가 사본 삭제를 기다립니다. 그동안 새 편집이 들어와 `rev`가 바뀌어도 `n === 0`으로 이동을 허용합니다. 온라인 ACK 대기 상태에서는 자동 보관도 예약되지 않아, ACK 없이 세션이 닫히면 새 편집을 잃습니다.  
근거 · 수정 2 지시서 R1-01, 수정 1 지시서 02·05, BH-model-503.  
제안 · 순변경 0을 판정한 순번도 기록하고, 삭제가 끝난 뒤 순번이 달라졌으면 최신 문서로 다시 보관합니다.

**[TP2406r-R2-02] 높음 · [CompareDialog.tsx:45](apps/web/src/pages/model/recover/CompareDialog.tsx#L45)**  
문제 · 엔터티를 남기고 관계만 지우도록 직접 고른 뒤, 별개 행이 바뀌어 재대조하면 관계 선택까지 풀립니다. 재대조 쪽은 `lone`을 반영해 해제 수를 계산하지만, 새 창은 `lone`을 빈 배열로 초기화해 실제 해제 수가 안내보다 커집니다.  
근거 · 수정 2 지시서 R1-03, BH-model-506.  
제안 · 유지할 행과 관계 단독 삭제 선택을 함께 넘겨 새 창을 초기화합니다.

**[TP2406r-R2-03] 높음 · [RecoverBand.tsx:168](apps/web/src/pages/model/recover/RecoverBand.tsx#L168)**  
문제 · 삭제할 양끝 엔터티와 함께 선택된 관계를 동료가 수정하면, 재대조가 관계를 선택에서 빼도 종속 규칙이 다시 선택합니다. 해제 안내가 0건으로 표시되고, 사용자가 바뀐 행을 다시 고르지 않아도 다음 적용에서 그 관계가 삭제됩니다.  
근거 · 수정 2 지시서 R1-03, BH-model-506의 적용 전 재확인.  
제안 · 바뀐 행을 다시 강제 선택하는 종속 묶음까지 풀고, 실제 해제 수를 표시합니다.

**[TP2406r-R2-04] 높음 · [ModelPage.tsx:1012](apps/web/src/pages/model/ModelPage.tsx#L1012)**  
문제 · 온라인에서 확정본을 열었을 때 복구 사본이 있으면 `offAt`이 `-1`이라 복구 띠가 603w 잠금 띠보다 앞에 들어갑니다. 기본 접힘 상태에서는 복구 띠만 표시되어 확정본 안내가 가려집니다.  
근거 · T-P2-603w 지시서 2항의 `#ban-lock`, BH-model-123·499.  
제안 · 오프라인 띠가 없어도 잠금 띠의 우선순위를 유지하고, 두 띠가 동시에 있는 기본 접힘 상태를 확인합니다.

수정 커밋과 충돌 해결 두 파일의 `git diff --check`를 통과했습니다. 실행 시험은 수행하지 않았습니다.