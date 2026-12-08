치명 0 · 높음 0 · 중간 2 · 낮음 0

T-P2-602c 재리뷰 3 통과 · 막는 실패 0건 · `outcome: succeeded`

- **R2-01 고침.** `Document.addConnection()`에서 `Connection.send()`를 감싸므로 생성자의 첫 awareness 전송부터 검사가 적용됩니다. SyncStep2·Update·awareness와 헤더 해석에 실패한 프레임은 읽기 문, 연결 상태, `reviewEpoch`를 전송 직전에 동기로 확인합니다. 보류 중에는 순서를 유지하고, 닫기 프레임은 즉시 보내며, 1024건을 초과하면 보류분을 폐기하고 연결을 닫습니다. `admit()` 이후에도 전송 직전에 다시 확인합니다. 일반 전송은 헤더 해석과 메모리 비교만 수행합니다. 신청자·결재선의 연결 유지와 `readOnly` 전환을 확인하는 통합 시험도 유지됐습니다. [server.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/apps/collab/src/server.ts:193) · [send-gate.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/apps/collab/src/send-gate.ts:81) · [freeze.test.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/apps/collab/test/integration/freeze.test.ts:268)
- **F-542의 기존 `catch` 지적은 고침.** `resync()`가 조회한 `DocCtl`을 기억하고, 성공 시 해당 인스턴스의 타이머만 지웁니다. 실패 시 현재 인스턴스가 바뀌었으면 재시도를 예약하지 않습니다. 타이머가 이미 대기열에 넣은 재시도는 아래 후속 항목으로 남습니다. [service.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/apps/collab/src/freeze/service.ts:138)

**참고 (followups)**

- **[TP2602c-R3-01] 중간 · `send-gate.ts:47`**  
  **문제** 실제 stateless 방송 프레임이 내용 검사를 건너뜁니다.  
  **근거** Hocuspocus 4.9.0의 `Document.broadcastStateless()`는 클라이언트에 `Stateless(5)`를 보냅니다. 가드는 `BroadcastStateless(6)`을 검사하며, 제품의 `fixed` 방송은 관계 ID를 담습니다. 정적 근거는 프레임 분류 누락까지입니다. [Document.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/node_modules/@hocuspocus/server/src/Document.ts:522) · [server.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/apps/collab/src/server.ts:493)  
  **제안** 문서 내용을 담은 방송을 호출 지점에서 표시해 같은 전송 검사를 적용하고, 실제 방송 경로를 시험합니다.
- **[TP2602c-R3-02] 중간 · `freeze/service.ts:162`**  
  **문제** 이전 인스턴스의 타이머가 넣은 재시도가 교체된 인스턴스에서 실행될 수 있습니다.  
  **근거** 타이머가 기존 인스턴스를 확인하고 `resync(name)`을 대기열에 넣은 뒤, 앞선 조회가 끝나기 전에 문서가 교체되면 재시도는 실행 시점에 새 인스턴스를 선택합니다. [service.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/apps/collab/src/freeze/service.ts:140)  
  **제안** 예약 당시 인스턴스를 재시도에 넘기고, 대기열에서 실행할 때 다시 비교합니다.

`git diff --check ab1b00c...3b20598` 통과. 시험 미실행.