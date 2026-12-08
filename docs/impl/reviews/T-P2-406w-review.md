치명 0 · 높음 6 · 중간 2 · 낮음 0

**outcome `failed`** · `Jake0415/t-p2-406w` · `fc7fc84...5ea9d92`

**[TP2406w-01] 높음 · [session.ts:245](apps/web/src/pages/model/collab/session.ts#L245)**  
문제 · 편집 가능한 연결의 SyncStep2가 `queue`에 남아도 값이 `0`이면 `goOnline()`이 `저장됨(서버)`을 표시합니다. 화면 시험도 첫 ACK 전에 이 표시를 기대합니다.  
근거 · 작업 지시서 §구현 3(029)은 SyncStep2를 보낸 쓰기로 세고, 아키텍처 §13.1은 영구 저장 ACK까지 저장 중으로 표시하도록 규정합니다.  
제안 · ACK 대상 메시지가 하나라도 남으면 저장 중으로 표시하고, 조회 전용 연결에서 ACK가 생략되는 빈 응답만 예외로 처리하세요.

**[TP2406w-02] 높음 · [hocusPort.ts:72](apps/web/src/pages/model/collab/hocusPort.ts#L72)**  
문제 · 끊긴 동안 provider에 쌓인 개별 UPDATE가 첫 수신 프레임에서 동기화 응답보다 먼저 나갑니다. 직전 연결에서 서버에 도달하지 못한 변경에 의존하는 UPDATE를 서버가 `incomplete`로 거부하면, 두 변경을 함께 복구할 SyncStep2가 처리되기 전에 세션이 종료됩니다. 재연결 단위 시험은 이 순서를 직접 공급하고 ACK를 가정합니다.  
근거 · 작업 지시서 §구현 3(129·130), provider 4.9.0 `resolveConnectionAttempt()`, `apps/collab/src/doc-ctl.ts:292`의 선행 변경 검사.  
제안 · 끊긴 동안의 변경을 Y.Doc에 유지하고, 재연결 시 서버 상태 벡터를 기준으로 의존 변경까지 묶어 한 번만 전송하세요.

**[TP2406w-03] 높음 · [session.ts:379](apps/web/src/pages/model/collab/session.ts#L379)**  
문제 · `review`·`confirmed` 잠금과 저장 실패에서 `held`를 계산해도 같은 Y.Doc이 provider에 남습니다. 이후 연결이 끊기면 자동 재연결의 SyncStep2가 해당 편집을 다시 실을 수 있습니다. 잠금 알림이 SyncStep2보다 먼저 와도 송신을 막는 경로가 없습니다.  
근거 · 작업 지시서 §구현 3의 state·save-failed 처리와 §금지의 자동 재전송 금지, 아키텍처 §13.1의 미반영 편집 분리.  
제안 · 보관한 변경을 재연결용 문서에서 분리하고, 잠금·저장 실패 뒤 실제 송신 프레임에 해당 변경이 들어가지 않는지 단언하세요.

**[TP2406w-04] 높음 · [session.ts:293](apps/web/src/pages/model/collab/session.ts#L293)**  
문제 · `ackedSv`는 모든 쓰기가 ACK될 때만 갱신됩니다. 두 편집 중 첫 편집만 ACK된 뒤 잠기거나 저장에 실패하면, 이미 저장된 첫 편집과 그사이 받은 원격 변경도 `held`에 섞입니다. 관련 시험은 잠금·저장 실패에서 보관 바이트의 내용을 확인하지 않습니다.  
근거 · 아키텍처 §13.1과 작업 지시서 §구현 3은 서버에 들어가지 못한 편집을 떼어 두도록 규정합니다.  
제안 · 부분 ACK와 원격 갱신을 반영한 기준을 유지하고, 부분 ACK 뒤의 `held`에 미확인 로컬 변경만 들어가는지 검증하세요.

**[TP2406w-05] 높음 · [session.ts:346](apps/web/src/pages/model/collab/session.ts#L346)**  
문제 · `rate-limited` 재시도는 기존 Y.Doc과 provider를 재사용해 SyncStep2로 전송합니다. 대기 중에도 화면은 편집 가능하므로, 거부 당시 떼어 둔 변경 외에 대기 중 편집까지 재시도에 섞일 수 있습니다.  
근거 · D-051이 채택한 작업 지시서 §확인 필요 2는 새 Y.Doc에 서버본을 받은 뒤, 떼어 둔 갱신만 `transactAtomic`으로 한 번 적용하도록 규정합니다.  
제안 · 새 연결에서 서버본과 권한을 확인한 뒤 거부 시점에 떼어 둔 갱신만 한 번 적용하세요.

**[TP2406w-06] 높음 · [session.ts:243](apps/web/src/pages/model/collab/session.ts#L243)**  
문제 · 서버가 편집을 메모리에 반영한 뒤 저장에 실패한 상태에서 [다시 시도]로 재연결하면, SyncStep2는 빈 응답이어도 클라이언트는 이전 연결의 미확인 편집을 이 응답에 배정합니다. 서버는 조회 전용 연결의 빈 응답에 ACK를 보내지 않고, 복구 후 저장 ACK도 기존 송신 연결에만 보냅니다. 새 연결은 서버가 저장을 마친 뒤에도 저장 실패 표시에 머뭅니다.  
근거 · BH-model-031, `apps/collab/src/server.ts:331`, `apps/collab/src/doc-ctl.ts:518`. 재시도 단위 시험은 실제로 오지 않는 ACK를 직접 주입합니다.  
제안 · 재연결 후 복구 상태와 영구 저장을 확인할 방법을 서버 계약에 맞추고, 기존 연결의 ACK가 유실되는 순서를 시험하세요.

**[TP2406w-07] 중간 · [session.ts:482](apps/web/src/pages/model/collab/session.ts#L482)**  
문제 · [다시 시도]는 WebSocket을 닫자마자 `connect()`를 호출합니다. 브라우저의 `close` 이벤트가 오기 전에는 provider 상태가 `Connected`여서 이 호출이 반환되고, 실제 연결은 이후 백오프 타이머까지 지연됩니다. 시험용 WebSocket은 `close`를 동기로 발생시킵니다.  
근거 · 작업 지시서 §구현 3·4(BH-model-031·F-468), provider 4.9.0 `connect()`·`onClose()`.  
제안 · 기존 소켓의 종료가 확인되면 즉시 한 번 연결하고, 비동기 종료 순서를 시험하세요.

**[TP2406w-08] 중간 · [session.ts:176](apps/web/src/pages/model/collab/session.ts#L176)**  
문제 · 활동 요청에서 `SESSION_REVOKED`를 받으면 로그인으로 이동하지만, WebSocket의 `session-revoked`는 권한 회수 잠금으로 처리합니다. 같은 회수에 두 응답이 경합하면 먼저 도착한 응답에 따라 화면과 미저장 편집의 처리 결과가 달라집니다.  
근거 · 작업 지시서 §구현 3·5(BH-model-034·F-393)는 활동 요청의 401을 대응하는 닫기 사유와 같게 처리하도록 규정합니다.  
제안 · 활동 요청과 WebSocket의 회수 통지를 같은 세션 종료 경로로 보내세요.

정적 검토에서 단위 52건과 화면 18건을 확인했고 명시적 건너뛰기는 발견하지 않았습니다. 시험 실행은 요청 범위에 따라 생략했습니다. `/collab` 프록시는 Vite 개발·미리보기 설정에만 있고 운영 이미지는 nginx를 사용합니다. BH-model-032·429의 다른 탭 저장 충돌은 CRDT 병합 적용으로 해당 없음에 동의합니다.