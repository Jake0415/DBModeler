치명 4 · 높음 5 · 중간 1 · 낮음 0

[TP2406r-01] 치명 · [leave.tsx:50](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/leave.tsx:50)  
문제: `/model?area=a1`에서 `/model?area=a2`로 이동하면 경로명이 같아 가로채기를 건너뜁니다. ACK를 기다리던 편집이 브라우저에 보관되기 전에 기존 세션이 닫힙니다.  
근거: T-P2-406r 할 일 3 · BH-model-503/504 · `ModelPage.tsx:81,156`  
제안: 경로명과 함께 문서 식별자를 비교하고, ACK 대기 중 영역 전환과 뒤로 가기를 시험합니다.

[TP2406r-02] 치명 · [leave.tsx:59](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/leave.tsx:59)  
문제: IndexedDB 쓰기를 기다리는 동안 편집할 수 있습니다. 쓰기 시작 후 추가한 편집이나 화면 종료 직전에 반영한 속성 입력은 기존 사본에 없는데도 이동합니다.  
근거: T-P2-406r 할 일 3 · 목업 2221행 · `keep.ts:55` · `ModelPage.tsx:150`  
제안: 대기 중인 입력을 먼저 확정하고, 이동 직전까지 편집을 잠그거나 최신 편집까지 저장됐는지 다시 확인합니다.

[TP2406r-03] 치명 · [RecoverBand.tsx:95](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/RecoverBand.tsx:95)  
문제: 복구 적용이 저장에 실패하면 띠를 다시 읽습니다. 이때 미확인 편집이 남아 있는 `session.doc`를 서버본으로 비교해 원래 사본을 삭제할 수 있습니다. 새 보관 쓰기까지 실패하면 유일한 사본을 잃습니다.  
근거: T-P2-406r 할 일 2·4·5 · 406w의 현재 연결 ACK 원칙 · `RecoverBand.tsx:80,144`  
제안: 사본 삭제와 잔여 행 판정에는 저장이 확인된 서버본을 사용하고, 적용 거부와 보관 실패가 겹쳐도 원본이 남는지 시험합니다.

[TP2406r-04] 치명 · [store.ts:131](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/store.ts:131)  
문제: 현재 조회한 버전과 사본 버전이 다르면 사본을 만료 처리합니다. 예를 들어 v3을 기준으로 정리하는 탭이 아직 확정되지 않은 v4 사본을 삭제할 수 있습니다.  
근거: Q-S2 · BH-model-511 · 목업 `assets/app.js:2008–2013`  
제안: 사본의 해당 버전이 확정됐거나 보관 기간이 지났다는 근거로 정리합니다. 버전이 다르고 확정 여부를 모르면 사본을 보존합니다.

[TP2406r-05] 높음 · [keep.ts:89](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/keep.ts:89)  
문제: 저장소 열기에 성공하면 실제 쓰기 전에 `kept`를 표시합니다. 쓰기에 실패해 `markKept(false)`를 호출해도 실세션은 `save.kind === 'kept'`를 유지할 수 있습니다.  
근거: T-P2-406r 할 일 1·2 · `collab/session.ts:335,787`  
제안: 최신 사본의 쓰기 완료 후 보관됨을 표시하고, 쓰기 실패와 IndexedDB 미지원에서 저장 상태와 안내 문구를 확인합니다.

[TP2406r-06] 높음 · [RecoverBand.tsx:158](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/RecoverBand.tsx:158)  
문제: 띠가 뜬 뒤 동료가 다른 행을 편집하면 `ok` 상태가 남아 비교 없이 적용됩니다. 비교 창을 이미 열었다면 그 사이 충돌로 바뀐 행도 기존 체크 상태로 적용됩니다.  
근거: Q-S3 · BH-model-505/506 · `RecoverBand.tsx:111` · `CompareDialog.tsx:38–39`  
제안: 실행 직전에 기준 서버본과 대조하고, 비교 도중 새로 충돌한 행은 선택을 해제한 뒤 다시 확인받습니다.

[TP2406r-07] 높음 · [compare.ts:312](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/compare.ts:312)  
문제: 사본에서 엔터티를 지운 뒤 동료가 해당 엔터티에 관계를 추가하면, 그 관계는 비교 행에 없는데도 엔터티를 적용할 때 함께 지워집니다.  
근거: BH-model-506 · T-P2-406r 할 일 5 · `compare.ts:88–89` · `packages/model-doc/src/deletion.ts:27–32`  
제안: 서버에서 새로 생긴 종속 관계를 삭제 영향에 포함하고, 사용자가 확인하기 전까지 엔터티 삭제를 막습니다.

[TP2406r-08] 높음 · [ImportUndo.tsx:20](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/imports/ImportUndo.tsx:20)  
문제: 영역의 가져오기 이력을 상태만으로 거릅니다. v3에서 가져온 적이 없어도 v2 확정본의 묶음을 v3에서 취소할 수 있는 것처럼 표시하고, 서버는 해당 요청을 거부합니다.  
근거: T-P2-406r 할 일 7 · BH-model-517 · `model-imports.service.ts:149,440–444`  
제안: 현재 버전에서 취소 가능한 묶음을 서버가 판정할 수 있도록 계약을 확인하고, 그 결과로 띠와 메뉴를 그립니다.

[TP2406r-09] 높음 · [ModelPage.tsx:502](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/ModelPage.tsx:502)  
문제: 공동 편집 세션의 로그인 이동에 세션 종료 표지가 없습니다. 미저장 편집이 있고 보관까지 실패하면 세션 만료나 회수 뒤 재로그인이 이동 확인 창에 막힙니다.  
근거: `sessionExit.ts:2–5,23–28` · `leave.tsx:50` · 406w 로그인 이동 경로  
제안: 기존 세션 종료 표지를 붙이고, 보관 실패 상태에서도 로그인 화면으로 이동하는지 시험합니다.

[TP2406r-10] 중간 · [leave.tsx:57](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406r/apps/web/src/pages/model/recover/leave.tsx:57)  
문제: 보관 성공 토스트에 위치 안내만 표시됩니다. 사용자가 토스트에서 바로 복구 사본 목록을 열 수 없습니다.  
근거: BH-model-503 · T-P2-406r 할 일 3 · 목업 2222행  
제안: 토스트에 마이페이지 복구 사본 탭으로 이동하는 액션을 연결합니다.

**outcome: failed.** `5fe4ed1...4448b3e` 정적 검토에서 신규 시험 선언 47건(단위 23건, 화면 24건)을 확인했습니다. 명시적인 건너뛰기 선언은 없었습니다. 보고된 406w 시험 9건의 변경은 이 범위에 없어 기대값 변경을 검증할 수 없었습니다. 시험은 실행하지 않았습니다.