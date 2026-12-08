치명 1 · 높음 0 · 중간 0 · 낮음 0

T-P2-602c 재리뷰 2 · 막는 실패 1건(치명 1 · 회귀 높음 0) · `outcome: failed`

- **TP2602c-R1-01 — 일부 고침.** `verifyFresh()`는 `resync()` 뒤 DB를 다시 읽고, 문서 상태와 DB 고정 유무가 일치한 행으로 판정합니다. 초기 동기화의 최종 열람 확인에는 아래 경합이 남아 있습니다. [server.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/apps/collab/src/server.ts:143)
- **TP2602c-R1-02 — 일부 고침.** 세션 조회가 끝나기 전에 `review` 전환으로 이미 닫힌 연결은 `admit()`이 거부합니다. 통합 시험은 해당 연결의 거부와 다른 연결의 유지를 확인하도록 작성됐습니다. 최종 확인 뒤의 상태 변경은 여전히 놓칩니다. [freeze.test.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/apps/collab/test/integration/freeze.test.ts:465)
- **TP2602c-R1-03(F-542) — 일부 고침, 후속 유지 의견.** 예약 타이머는 문서 이름당 하나이며, 콜백은 인스턴스가 바뀌면 재시도하지 않습니다. 다만 진행 중인 이전 인스턴스의 조회가 실패하면 `catch`가 현재 인스턴스를 다시 찾아 그 실패의 재시도를 예약할 수 있습니다. F-542는 이 경로까지 정리한 뒤 닫는 편이 맞습니다. [service.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/apps/collab/src/freeze/service.ts:138)

**[TP2602c-R2-01] 치명 · [server.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/apps/collab/src/server.ts:391)**  
**문제** `admit()`의 마지막 확인과 `SyncStep1` 응답 사이에 `await admit()`과 Hocuspocus의 `await beforeSync()`가 남습니다. 그 사이 `review` 전환이 읽기 문을 닫거나 연결을 닫으면, 이미 통과한 요청에서 결재 대상 데이터가 응답에 담길 수 있습니다.  
**근거** `SyncStep1` 분기는 쓰기 가능 여부만 갱신합니다. Hocuspocus 4.9.0은 훅이 끝난 뒤 열람 권한을 다시 확인하지 않고 `readSyncStep1()`을 호출합니다. 백엔드 설계 §13.2는 신청자와 결재선에만 `review` 구독을 허용합니다. [MessageReceiver.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/node_modules/@hocuspocus/server/src/MessageReceiver.ts:329) · [백엔드 설계 §13.2](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602c/docs/arch/01-backend-architecture-v1.md:323)  
**제안** 응답 직렬화·전송을 읽기 문, 연결 종료, `reviewEpoch`를 최종 확인하는 동기 구간에 묶고, 최종 확인 뒤 상태가 바뀌는 경우에도 응답 데이터가 전송되지 않는지 검증합니다.

정적 검토에서 일반 편집의 추가 DB 조회나 새 교착 경로는 확인되지 않았습니다. `git diff --check`는 통과했고, 시험은 실행하지 않았습니다.