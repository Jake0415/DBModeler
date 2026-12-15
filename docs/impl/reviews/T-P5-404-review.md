# T-P5-404 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium) — 74ee5b77

치명 0 · 높음 4 · 중간 0 · 낮음 0

- [TP5404-01] 높음 · [entity-library.service.ts:59](apps/api/src/entity-library/entity-library.service.ts:59) · 보관 영역(`off`)의 작업본도 등록·해제 요청이 collab까지 진행됩니다. 33 §3-5의 편집 제한에 맞춰 영역 상태를 재검사하고 RPC 전에 거부하세요.
- [TP5404-02] 높음 · [system-life.service.ts:396](apps/api/src/catalog/system-life.service.ts:396) · 세트가 30개일 때 새 컬럼을 오래된 `If-Match`로 추가하면 F-1658의 `409 CONFLICT_STALE_REVISION`보다 `400 VALIDATION_FORMAT`이 먼저 반환됩니다. 중복 여부, 리비전, 추가 후 세트 검증 순으로 검사하세요.
- [TP5404-03] 높음 · [entity-library.controller.ts:48](apps/api/src/entity-library/entity-library.controller.ts:48) · 두 DELETE의 실제 오류가 `model-w2` 계약에서 빠집니다. 라이브러리 해제는 참조·삭제 엔터티에 `VALIDATION_FORMAT`을, [시스템 컬럼 삭제](apps/api/src/catalog/system-life.controller.ts:171)는 `If-Match` 누락·형식 오류에 각각 `VALIDATION_REQUIRED_INPUT`·`VALIDATION_FORMAT`을 반환합니다. 계약과 컨트롤러 선언을 맞추고 실제 응답을 단언하세요.
- [TP5404-04] 높음 · [p5-404-library.test.ts:261](apps/api/test/integration/p5-404-library.test.ts:261) · RP-R03 시험의 `expect(HR).toBeTruthy()`는 준비한 영역 ID만 확인합니다. 참조 사용처가 모두 이전 판이라 판 비교를 제거해도 시험이 통과합니다. 최신 판을 참조하는 사용처도 준비하고 outbox 대상과 알림에서 제외되는지 확인하세요.

선별 시험 242건 통과. 메일 시험 파일 1개는 임시 디렉터리 생성 권한 오류(`EPERM`)로 실행되지 않았으며, DB 통합 시험은 재실행하지 않았습니다.
### 조정자 판정
- 막는 실패 4(TP5404-01 ~ 04) → 수정 1([specs/T-P5-404-fix1.md](../specs/T-P5-404-fix1.md), opus-5-5 medium). 병합 준비로 openapi.test 목록 · 개수 갱신 + openapi.json 커밋을 함께 넣음(209 병합 G4 실패 재발 방지).
- 작업자 자진 보고: worker/src/notify/context.ts에 heredoc(cat >>)으로 함수 덧붙임 1회 — 리뷰에서 내용 문제 없음. 수정 1 지시서에 금지 문구 강화.

## 재리뷰 1 (gpt-6.2-sol · medium) — 수정 1 1b11e394

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- [TP5404-01] 고쳐짐 · [entity-library.service.ts:64](apps/api/src/entity-library/entity-library.service.ts:64) · 등록과 해제 모두 권한을 재검사하는 트랜잭션 안에서 `off`를 다시 읽고, 보관 영역이면 RPC 호출 전에 409로 거부합니다.
- [TP5404-02] 고쳐짐 · [system-columns.ts:94](apps/api/src/catalog/system-columns.ts:94) · 추가는 중복 → 리비전 409 → 세트 검증 400 순입니다. 빼기는 대상 없음 → 리비전 409 순이며 세트 검증은 없습니다. [저장 바 PUT](apps/api/src/catalog/system-life.service.ts:331)은 별도 경로로, 입력을 검증한 뒤 리비전을 확인하고 무변경을 판정합니다. F-1658의 적용 범위는 추가와 빼기입니다.
- [TP5404-03] 고쳐짐 · [model-w2-contract.test.ts:65](apps/api/test/entity-library/model-w2-contract.test.ts:65) · 두 DELETE의 누락 오류 코드가 컨트롤러와 계약 조각에 반영됐고 계약 시험이 통과했습니다.
- [TP5404-04] 고쳐짐 · [p5-404-library.test.ts:264](apps/api/test/integration/p5-404-library.test.ts:264) · 판 비교를 메모리에서 제거하자 최신 판 사용처 `CUR`이 알림 대상에 추가되어 outbox 대상 목록 단언이 실패함을 확인했습니다.

Fastify 등록 라우트와 커밋된 OpenAPI 문서가 일치했고, 268개 operation의 ID와 권한 목록도 일치했습니다. 시험 52건이 통과했습니다. OpenAPI 파일 쓰기 시험 1건은 임시 디렉터리 권한 오류로 실패했고, DB 통합 시험 11건은 컨테이너 런타임을 사용할 수 없어 실행되지 않았습니다.
### 조정자 판정
- 통과 → main 병합. 병합 때 api:generate로 packages/api-client 생성물 커밋. 리뷰어 환경 EPERM · 통합 미실행은 리뷰어 샌드박스 문제(작업자 통합 11 통과).
