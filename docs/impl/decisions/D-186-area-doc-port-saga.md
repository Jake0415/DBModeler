# D-186 영역 작업본 포트 호출 순서 — 트랜잭션 안 호출(D-185) → 커밋 뒤 호출 + 보상 트랜잭션

- 날짜: 2026-12-17 · 결정: 조정자(위임 모드) · 사후 검토 대상 · 관련: D-185 · T-P6-303 · T-P6-202
- 문제(303 작업자 질문 msg_e9a1bdbba4e3): D-185 호출 규칙 '영역 행을 잠근 api 트랜잭션 안에서 포트 호출'은 실제 collab로 동작할 수 없다. ① api가 catalog.areas · model.model_versions를 FOR UPDATE로 잡은 채 부르면 collab 묶음 트랜잭션(별도 DB 연결)의 FOR SHARE · FOR NO KEY UPDATE · 외래 키 FOR KEY SHARE가 막혀 lock_timeout(15초) → 503 ② 복제의 새 영역 · v1 버전 행은 api 커밋 전이라 collab이 볼 수 없다.
- 결정(작업자 추천안 채택):
  1. **옮기기**: tx1(잠금 · 판정 · 계획 · DB 쓰기 · 감사) 커밋 → `port.retype`(멱등 requestKey) → 실패면 **보상 tx**(system_code · 할당 되돌림, rev+1, 감사 '작업본 실패로 되돌림') 뒤 409 `area_doc_failed`.
  2. **복제**: tx1(새 영역 행 + 감사) 커밋 → `port.cloneDoc` → 실패면 보상 tx(새 영역 행 삭제 — 이력 없음, 감사) 뒤 409.
  3. **모두 처리**: 영역마다 같은 방식.
  4. 포트에 **되돌림 메서드**(retype 되돌림 = 변경 전 값 복원 묶음 · 복제 대상 비우기)를 더해, 포트 성공 뒤 DB 단계가 실패하는 경우(Y-02)에 쓴다.
  5. 조건: ① 커밋 ~ 포트 완료 사이에 그 영역 작업본 편집을 막는다(기존 move-hold 방식 재사용 우선) ② 보상 tx는 자기가 바꾼 칸만, rev를 다시 읽어 되돌린다 ③ api가 커밋 뒤 · 포트 전에 죽는 경우의 복구 경로(같은 requestKey 재시도 또는 보상)를 두거나, 마이그레이션이 필요하면 조정자에게 묻는다 ④ 202의 잠금 순서(시스템 → 영역 → 버전)와 응답 순서(세션 · 권한 재검사 먼저)는 바꾸지 않는다.
  6. 303 범위 확장: apps/api/src/area-life/area-life.service.ts의 move · clone · bulk 포트 호출부와 area-doc.port.ts 인터페이스(revert) 수정 허용.
- 영향: D-185의 'DB · 감사 변화 없음 · 트랜잭션 전체 되돌림'(Y-02) 표현은 '보상 tx로 되돌리고 감사를 남김'으로 바뀐다 — 실패 시 감사 행이 2개(실행 · 되돌림) 남는다.
- 되돌리기: 포트 환경값(COLLAB_RPC)을 비우면 D-185의 503 area_doc_pending 경로로 돌아간다.
