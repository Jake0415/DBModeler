치명 2 · 높음 0 · 중간 1 · 낮음 0

T-P2-602c 재리뷰 1 · 막는 실패 2건 · `outcome: failed`

- **TP2602c-01 — 일부 고침.** 신규 접속에서 DB 상태를 읽고, 기존 연결의 열람 권한 조회가 실패하면 연결을 닫습니다. 인증과 메시지 처리에 각각 권한 경합이 남아 있습니다.
- **TP2602c-02 — 고침.** 정책 조회를 같은 풀 연결과 같은 `REPEATABLE READ` 트랜잭션 안으로 옮겼습니다.
- **TP2602c-03 — 고침.** `submissionOf()` 본문을 복원하고, 지원하지 않는 `schemaVer`는 체크포인트 삽입 전에 `load-failed`로 처리합니다.
- **TP2602c-04 — 일부 고침.** DB 재조회에 지수 재시도를 추가했습니다. 대기 중인 타이머의 중복과 종료 처리가 남아 있습니다.
- **TP2602c-05 — 고침.** DB 고정 칸을 우선하고, 조건부 정리 뒤 최신 행에서 칸이 비었을 때 쓰기를 재개합니다. 칸이 남아 있으면 freeze RPC는 다른 키를 거부합니다.

**[TP2602c-R1-01] 치명 · [server.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/apps/collab/src/server.ts:148)**  
`verifyFresh()`가 기다린 `resync()`에서 문서가 `review`로 바뀌어도, 접속 판정은 앞서 읽은 `edit` 행을 사용해 결재 열람 검사를 건너뜁니다. 새 연결은 재검사 시점에 미등록 상태이며, Hocuspocus는 `connected` 훅 전에 대기 메시지를 처리합니다. 백엔드 §13.2에 맞게 등록 전 최종 상태와 열람 권한을 함께 판정해야 합니다.

**[TP2602c-R1-02] 치명 · [server.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/apps/collab/src/server.ts:353)**  
`readGate`와 `closedReason`을 확인한 메시지가 세션 조회를 기다리는 동안 `review` 전환으로 연결이 닫힐 수 있습니다. 세션 조회가 끝나면 후속 확인 없이 동기화 읽기가 실행될 수 있습니다. 백엔드 §13.2에 맞게 마지막 비동기 조회 뒤, 동기화 응답을 만들기 전에 차단 상태와 연결 종료를 다시 확인해야 합니다.

**[TP2602c-R1-03] 중간 · 후속 · [service.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/apps/collab/src/freeze/service.ts:150)**  
실패할 때마다 타이머가 추가됩니다. `stop()` 이후에도 이미 예약된 콜백이 `resync()`를 호출할 수 있고, 문서를 다시 적재하면 이전 타이머가 새 인스턴스에도 실행될 수 있습니다. 문서 인스턴스별 타이머를 하나로 관리하고 성공·문서 해제·서비스 종료 시 취소하는 방향이 적절합니다.

`1142b5e...2a9e69f` 정적 검토와 `git diff --check`를 마쳤습니다. 시험은 실행하지 않았습니다.