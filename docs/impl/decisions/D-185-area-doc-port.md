# D-185 영역 옮기기 · 복제 · 모두 처리의 작업본(Yjs) 변경 — apps/api 포트로 분리, collab 묶음 종류는 T-P6-303

- 날짜: 2026-12-17 · 결정: 조정자(위임 모드) · 사후 검토 대상 · 관련: T-P6-101(계약) · T-P6-202(BE) · T-P6-402(FE)
- 문제(202 작업자 질문): areasMove · areasClone · areasBulkRun은 작업본을 고쳐야 한다 — ① 컬럼 타입을 대상 DBMS 매핑으로 변환 ② 나가는 참조(entity.ref.area)를 대상 복제본으로 다시 잇기 ③ 복제는 원본 작업본을 새 영역 v1 문서로 복사. 지금 collab RPC · packages/model-doc BATCH_KINDS(batch-protocol.ts) · apps/collab server.ts:742 경로에 이 셋이 없다. 101 계약이 이 경로를 빠뜨림.
- 결정:
  1. 202는 13개 operation을 모두 구현하되 작업본 변경은 apps/api 안 포트 **AREA_DOC_PORT(retype · relink · cloneDoc)**로 분리 — 시험은 가짜 포트.
  2. 실제 포트가 끼워지기 전: 작업본 변경이 필요 없는 옮기기(변환 0 · 다시 이음 0)는 실행. 변경이 필요한 옮기기 · 복제 · 모두 처리는 **503 SERVER_UNAVAILABLE + detail.reason='area_doc_pending'**(트랜잭션 전 판정 — DB · 감사 변화 없음).
  3. **T-P6-303(새 작업)**: packages/model-doc BATCH_KINDS에 area_retype · area_relink · area_clone + apps/collab RPC 구현 + apps/api 실제 포트 연결. 공용 패키지 작업이므로 **R05 다음, 102 앞**(402 화면 · E2E가 기다림).
- 되돌리기: 303이 병합되면 2의 503 경로는 실제 포트로 바뀐다(포트 provider 한 곳 교체). 303이 늦어지면 402 E2E 중 변경 필요한 옮기기 · 복제 행은 G6에서 실패로 남고 결정 기록으로 다룬다.
