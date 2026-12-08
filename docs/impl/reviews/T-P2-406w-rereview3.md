치명 0 · 높음 1 · 중간 0 · 낮음 0  
막는 실패 1건 · outcome `failed` · `16865ba...84f4b88` 정적 재리뷰. 테스트는 실행하지 않았습니다.

**TP2406w-R2-01 고침.** `readOnly:false` 뒤에도 `failHeld`가 남아 있으면 다음 자동 재연결의 SyncStep2를 차단합니다. 확장된 시험은 자동 연결에서 쓰기 0건과 편집 보관을 확인하고, [다시 시도] 뒤 해당 편집이 실린 프레임의 ACK로 저장 완료되는지 단언합니다. [session.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/src/pages/model/collab/session.ts:507) · [model-collab-units.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/test/model-collab-units.test.ts:533)

`confirm` 재귀는 ACK된 프레임과 그 프레임이 대신 확인하는 송신에 한정됩니다. 일반 끊김의 재전송과 쓰기 거부의 종료 경로에서 회귀를 발견하지 않았습니다. 보관 바이트는 현재 `ui − base`에서 다시 계산하므로 복구 뒤의 미확인 편집도 포함합니다. [session.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/src/pages/model/collab/session.ts:337)

**[TP2406w-R3-01] 높음 · `session.ts:454`**  
문제 · 저장 실패 복구 알림 뒤 미확인 편집이 남은 채 끊겼다가 `review` 또는 `confirmed` 상태로 재연결되면, 새로 적용된 `parked` 분기가 잠금 사유를 ‘서버 저장 실패’로 덮어씁니다. 화면에 [다시 시도]가 표시되지만 잠금이 송신을 차단합니다.  
근거 · `T-P2-406w.md` 상태 알림 규칙(BH-model-028·033·037·431)은 버전 잠김 안내와 미확인 편집 보관을 요구합니다. `refresh()`가 `state.lock`보다 `parked`를 먼저 처리해 `retry:true`를 설정하고, 화면이 이를 표시합니다. [사양](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/docs/impl/specs/T-P2-406w.md:36) · [session.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/src/pages/model/collab/session.ts:454) · [ModelHead.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406w/apps/web/src/pages/model/ModelHead.tsx:14)  
제안 · 편집 보관과 송신 차단을 유지하면서 잠금 상태의 저장 사유와 안내를 우선하세요. 재연결 시 잠금 사유, [다시 시도] 미표시, 쓰기 0건을 함께 확인하세요.