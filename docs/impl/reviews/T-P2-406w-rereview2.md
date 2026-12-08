치명 0 · 높음 1 · 중간 2 · 낮음 0  
막는 실패 1건 · outcome `failed` · `6ed5deb...16865ba` 정적 재리뷰. 테스트는 실행하지 않았습니다.

- **R1-01 고침.** 현재 연결의 쓰기 허용 `state` 전에는 SyncStep2를 차단하고, 허용 뒤 `sendRaw`로 한 번 보냅니다. Hocuspocus는 대기 메시지 처리를 시작한 뒤 `connected` 훅을 호출하므로 `stateLate`는 가능한 순서입니다. [session.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/src/pages/model/collab/session.ts:667)
- **R1-02 고침.** `base`의 삭제 범위를 빼고, V1 꼬리 비교가 실패하면 전체 갱신을 반환합니다. 꼬리 비교가 잘못 일치할 수 있는 경우는 R2-02에 적었습니다. [session.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/src/pages/model/collab/session.ts:198)
- **R1-03 고침.** 대기 중 편집을 보관하고, 재시도에서는 거부 시점에 떼어 둔 갱신만 한 번 적용합니다. [session.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/src/pages/model/collab/session.ts:386)
- **R1-04 고침.** 일반 끊김에서 미확인 삭제를 실은 SyncStep2의 ACK로 저장을 확인합니다. 거부로 종료됐거나 잠긴 세션은 재전송을 차단합니다. [session.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/src/pages/model/collab/session.ts:667)
- **R1-05 안 고침.** 복구 알림만으로 저장 완료를 표시하던 문제는 고쳤습니다. 첫 배치 복구 뒤 후속 ACK 전에 끊기면 [다시 시도] 없이 미확인 편집을 재전송합니다. R2-01 참조.
- **R1-06 안 고침.** 복구 알림이 배치 ACK보다 먼저 오는 순서는 맞습니다. 배치 경계와 ACK 집계는 R2-03 참조.

**[TP2406w-R2-01] 높음 · `session.ts:496`**  
문제 · `save-failed` → 첫 배치 커밋과 `readOnly:false` → 후속 배치 커밋 전 재시작 순서에서, 복구 알림이 `saveFailed`를 지워 남은 편집이 `parked`에 들어가지 않습니다. 다음 자동 연결의 SyncStep2가 해당 편집을 보냅니다.  
근거 · 재리뷰 지시서 9줄의 [다시 시도] 조건. 기존 시험은 끊긴 직후 `held`만 확인하며 다음 자동 연결의 송신은 확인하지 않습니다. [session.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/src/pages/model/collab/session.ts:619) · [model-collab-units.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/test/model-collab-units.test.ts:533)  
제안 · 저장 실패 당시 미확인 편집의 자동 송신 차단을 해당 ACK나 사용자의 [다시 시도]까지 유지하고, 다음 자동 연결의 쓰기 0건을 검증하세요.

**[TP2406w-R2-02] 중간 · 후속 · `session.ts:202`**  
문제 · Yjs가 `pendingDs`를 합치면 꼬리 일치만으로 삭제 집합의 시작을 확인할 수 없습니다. 예를 들어 원래 꼬리 `[1,1,1,0,1]`은 병합된 `[2,2,1,0,1,1,1,0,1]` 끝과 일치하지만, 교체 지점은 앞 삭제 범위의 길이 바이트입니다.  
근거 · 수정 2 지시서의 전체 갱신 반환 조건과 Yjs `encoding.js:522–538`. 정상 세션에서 이 상태에 도달하는 경로는 확인하지 못했습니다.  
제안 · 대기 중인 삭제나 구조가 있으면 전체 갱신을 반환하세요.

**[TP2406w-R2-03] 중간 · 후속 · `collabFake.ts:191`**  
문제 · 가짜 서버는 호출자가 정한 개수로 배치를 자르고 항목마다 `n:1`을 보냅니다. 실제 서버는 진행 중인 저장 배치의 경계를 유지하고 커밋 뒤 연결별로 ACK를 합칩니다.  
근거 · 수정 2 지시서 9줄의 배치·ACK 계약. [doc-ctl.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/collab/src/doc-ctl.ts:479)  
제안 · 첫 저장 시도의 배치 경계를 고정하고, 같은 연결의 여러 프레임을 `n > 1`인 ACK로 확인하는 경우를 포함하세요.