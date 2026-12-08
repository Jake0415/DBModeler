치명 0 · 높음 1 · 중간 1 · 낮음 0

**[TP2406s-01] 높음 · [apps/collab/src/doc-ctl.ts:527](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406s/apps/collab/src/doc-ctl.ts:527)**  
**문제** 새 연결이 첫 `SyncStep2`를 받기 전에 저장 완료 `seq`를 받을 수 있다. Hocuspocus는 첫 동기화 요청을 처리하기 전에 연결을 문서에 등록한다. 그 사이 동료 편집이 커밋되면 `announceSeq()`는 대기 중인 갱신을 내보내고 새 연결에도 순번을 보낸다. 등록 전에 이미 방송된 저장분은 첫 `SyncStep2`가 도착할 때까지 새 연결의 Y.Doc에 빠져 있을 수 있다. 서버 묶음도 같은 방송 경로를 쓴다.  
**근거** `T-P2-406s.md` §할 일은 수신 연결이 알림 시점에 해당 순번까지의 저장분을 모두 담도록 요구한다. `asContent`는 열람 가능 여부를 확인하며, 일반 방송에는 첫 동기화 완료 조건이 없다.  
**제안** 첫 `SyncStep2` 응답이 송신 큐에 들어간 연결에만 `seq`를 방송한다. 새 연결의 첫 응답을 대기시킨 상태에서 동료 저장이 끝나는 통합 시험으로 알림 순서와 수신 시점 문서 내용을 함께 검증한다.

**[TP2406s-02] 중간 · [apps/collab/test/integration/checkpoint.restore.test.ts:165](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406s/apps/collab/test/integration/checkpoint.restore.test.ts:165)**  
**문제** 같은 `seq`가 다시 오면 `at.set`이 첫 알림 시점의 문서 상태를 덮어쓴다. 앞선 알림에서 저장분이 빠져 있어도 뒤의 같은 순번 알림으로 내용 단언이 통과할 수 있다. 늦게 접속한 C는 순번 값만 확인한다.  
**근거** `T-P2-406s.md` §시험은 Y 갱신이 순번 알림보다 먼저 도착하는지 확인하도록 요구한다.  
**제안** 알림마다 받은 시점의 상태를 기록해 각각 검증하고, C의 첫 알림에도 `holdsUpTo`를 적용한다.

**결과** `failed`. 지정 diff를 정적으로 검토했다. 기존 되돌리기 단언 변경과 추가 시험의 skip은 발견하지 않았다. 테스트는 실행하지 않았다.