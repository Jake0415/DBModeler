치명 2 · 높음 2 · 중간 1 · 낮음 0

**막는 실패 4건 · outcome `failed`** · T-P2-406r 재리뷰 1 (`4448b3e...5457acd`)

- **TP2406r-01 고침** — 영역 변경과 뒤로 가기를 가로채며, 추가 화면 시험은 이동 후 사본을 확인합니다. 공통 이동의 토스트 단언은 그대로입니다. 새 영역 전환 시험에는 토스트 단언이 없어 그 경로의 안내는 직접 검증하지 않습니다. 커밋과 조정자 기록에서 생략 이유는 확인할 수 없었습니다. [이동 판정](apps/web/src/pages/model/recover/leave.tsx:43) · [화면 시험](apps/web/test/model-recover-page.test.ts:527)
- **TP2406r-02 안 고침** — 가로챈 이동에서는 대기 입력을 먼저 확정하지만, 쓰기 도중 들어온 삭제를 최신 사본 판정이 놓칩니다. 속성 입력만 대기 중이면 가로채기 조건에도 걸리지 않습니다. [이동 처리](apps/web/src/pages/model/recover/leave.tsx:61)
- **TP2406r-03 고침** — 사본 삭제와 잔여 행 판정에 ACK로 확인된 서버본을 사용합니다. 회귀 시험에는 아래 후속 지적이 있습니다. [복구 띠](apps/web/src/pages/model/recover/RecoverBand.tsx:101)
- **TP2406r-04 안 고침** — 만료 정리는 다른 버전을 `locked`로 보존하지만, 복구 띠가 현재 버전과 비교한 뒤 삭제할 수 있습니다. [복구 띠](apps/web/src/pages/model/recover/RecoverBand.tsx:104)
- **TP2406r-05 안 고침** — 최초 쓰기는 완료를 기다리고 실패 시 표시를 되돌립니다. 이미 보관한 뒤 새 편집이 들어오면 새 쓰기가 끝나기 전에도 `kept`가 남습니다. [보관 상태](apps/web/src/pages/model/recover/keep.ts:90)
- **TP2406r-06 안 고침** — 적용 직전 재대조는 추가됐으나, 재대조 후 사용자 선택을 기본값으로 초기화합니다. [비교 창](apps/web/src/pages/model/recover/CompareDialog.tsx:43)
- **TP2406r-07 안 고침** — 처음 보인 새 관계는 삭제 영향에 표시하고 기본 해제합니다. 비교 창이 열린 뒤 추가된 관계는 재대조에서 놓칠 수 있습니다. [적용 직전 대조](apps/web/src/pages/model/recover/RecoverBand.tsx:157)
- **TP2406r-08 고침** — 버전 없는 이력의 취소 진입을 띠·더 보기·패널에서 모두 숨깁니다. [화면 시험](apps/web/test/model-recover-page.test.ts:604)
- **TP2406r-09 고침** — 공동 편집 세션의 로그인 이동에 종료 표지를 붙여, 미저장 편집이 있어도 이동 확인 창을 거치지 않습니다. [로그인 이동](apps/web/src/pages/model/ModelPage.tsx:509)

**[TP2406r-R1-01] 치명 · [keep.ts:123](apps/web/src/pages/model/recover/keep.ts:123)**  
문제 · IndexedDB 쓰기 중 지운 항목을 되살리는 `del` 표식 제거는 Yjs 상태 벡터를 바꾸지 않습니다. 이전 사본으로 최신 편집까지 보관했다고 판정해 이동하면 되살리기가 유실됩니다. 이미 `kept`인 상태에서는 후속 편집을 쓰는 동안에도 보관 표시가 유지됩니다.  
근거 · 수정 지시서 02·05, BH-model-503.  
제안 · 삭제를 포함한 문서 변경으로 사본의 최신 여부를 판정하고, 후속 쓰기가 완료되기 전에는 보관 표시를 해제합니다.

**[TP2406r-R1-02] 치명 · [RecoverBand.tsx:104](apps/web/src/pages/model/recover/RecoverBand.tsx:104)**  
문제 · v4 사본의 변경값이 v3 서버본과 우연히 같으면 v3 탭에서 비교 행이 0이 되어 v4 사본을 삭제합니다.  
근거 · 수정 지시서 04, Q-S2, BH-model-511.  
제안 · 비교 행이 0이라는 이유로 자동 삭제할 때는 사본과 서버본의 버전 일치를 확인합니다.

**[TP2406r-R1-03] 높음 · [CompareDialog.tsx:43](apps/web/src/pages/model/recover/CompareDialog.tsx:43)**  
문제 · 재대조로 창을 다시 열면 사용자가 해제한 행이 다시 선택됩니다. 충돌이 해소된 행도 선택을 풀었다는 안내와 달리 기본 선택으로 돌아올 수 있습니다.  
근거 · 수정 지시서 06, BH-model-506의 고른 항목 적용.  
제안 · 기존 선택을 유지하면서 대조 중 바뀐 행만 해제합니다.

**[TP2406r-R1-04] 높음 · [RecoverBand.tsx:157](apps/web/src/pages/model/recover/RecoverBand.tsx:157)**  
문제 · 이미 충돌 표시가 붙은 엔터티를 사용자가 고른 뒤 동료가 관계를 추가하면 `now`, `both`, `dead`가 모두 그대로일 수 있습니다. 새 관계가 안내 없이 함께 지워집니다.  
근거 · 수정 지시서 07, BH-model-506의 종속 관계 확인.  
제안 · 적용 직전에 삭제 영향에 포함된 관계의 ID도 대조하고, 달라졌으면 선택을 풀어 다시 확인받습니다.

**[TP2406r-R1-05] 중간 · 후속 · [model-recover-page.test.ts:560](apps/web/test/model-recover-page.test.ts:560)**  
문제 · `kv.fail`은 새 사본 쓰기와 기존 사본 삭제를 함께 실패시켜, 잘못된 삭제 시도가 있어도 시험이 통과할 수 있습니다.  
근거 · 수정 지시서 03의 원본 보존 시험.  
제안 · 쓰기만 실패하게 하고 원본 삭제 호출이 없음을 단언합니다.

정적 검토와 `git diff --check`를 완료했습니다. 시험은 실행하지 않았습니다.