# T-P5-402 리뷰 기록 — W2 계약

## 리뷰 1 (2026-12-15, gpt-6.2-sol · medium, 커밋 69fcb96e)

치명 0 · 높음 3 · 중간 4 · 낮음 0

- [TP5402-01] 높음 · [apps/worker/src/notify/handlers.ts:46](apps/worker/src/notify/handlers.ts:46) · `model.lib_changed`가 worker 처리기와 토픽 목록에서 빠져 G4 타입 검사와 outbox 대조 시험이 실패한다. 현 상태에서 이벤트를 쓰면 알림 없이 전달 완료로 표시된다. 404의 발행·처리를 함께 병합하거나 처리기가 등록될 때까지 해당 토픽을 보류한다.
- [TP5402-02] 높음 · [model-w2.openapi.json:392](packages/api-client/contract/fragments/model-w2.openapi.json:392) · 등록·해제 403 예시가 `areaId`만 받은 요청에 `detail.systemCode`를 반환해 영역과 시스템의 연결을 노출한다(D-123 ⑤). 두 예시에서 시스템 코드를 제거하고 범위 거부 응답을 대조한다.
- [TP5402-03] 높음 · [packages/rules/src/model-w2.ts:89](packages/rules/src/model-w2.ts:89) · 서브타입이 없는 `split`을 저장할 수 있는데 물리 계획은 테이블을 하나도 반환하지 않는다. 구분 속성이 없는 `one`과 슈퍼 PK가 없는 `each`도 각각 구분 컬럼과 유효한 FK 없이 계획을 반환한다(33 §4). 전략별 전제와 저장·DDL 차단 조건을 계약에 명시한다.
- [TP5402-04] 중간 · [0045_p5_402_w2.sql:34](packages/db/migrations/0045_p5_402_w2.sql:34) · `pending → applied` 갱신에 `applied_seq`를 함께 주면 트리거가 그 값을 받아 같은 시각의 반영 순서를 바꿀 수 있다(33 §3-4). 기존 순번이 없으면 항상 `nextval`을 쓰고 이 전이를 시험한다.
- [TP5402-05] 중간 · [0045_p5_402_w2.sql:5](packages/db/migrations/0045_p5_402_w2.sql:5) · 문서대로 되돌리면 W2 적용 후 저장한 제외 유형과 실제 반영 순번이 사라진다. 기존 행을 보존하는 롤백 절차에 두 값의 보존·복원 방법과 새 토픽 행의 처리 조건을 명시한다.
- [TP5402-06] 중간 · [model-w2.openapi.json:927](packages/api-client/contract/fragments/model-w2.openapi.json:927) · 시스템 컬럼 추가·삭제는 무변경 재시도에 현재 세트를 돌려준다고 하면서, 이전 `If-Match`에는 409를 규정한다. 첫 응답을 잃은 재시도에서 두 조건이 동시에 맞으므로 판정 순서와 응답을 명시한다.
- [TP5402-07] 중간 · [model-w2.openapi.json:1546](packages/api-client/contract/fragments/model-w2.openapi.json:1546) · 시점 비교 CSV 계약에 목업의 셀 이스케이프와 수식 해석 방지가 빠져 있다. 기존 사전 변경 내역의 `csvCell`을 재사용하도록 명시한다.

검증 · 선별 시험 45건 통과, worker 토픽 대조 1건 실패. worker 타입 오류 `TS2741` 2건을 확인했다. API 계약 대조는 179건 통과·6건 실패, 웹 타입 검사는 오류 2건이었다. API와 웹 실패는 D-168에 기록된 C3 실패와 일치했다. DB 통합 시험과 롤백은 재실행하지 않았다.

### 조정자 판정
- 막는 실패 3(TP5402-01 ~ 03) → 수정 1([specs/T-P5-402-fix1.md](../specs/T-P5-402-fix1.md)). 01은 토픽을 404에서 발행 · 처리기와 함께 켜는 쪽으로.
- 중간 4(TP5402-04 ~ 07) → F-1656 ~ F-1659.
- 리뷰어가 본 C3 계약 대조 6건 · web 타입 2건은 브랜치가 209 첫 커밋 · 208w 병합 전이라서 — 수정 1에서 git merge main.
- 작업자 자진 보고한 node -e 사용: 결과 내용 문제 지적 없음(D-169).

## 재리뷰 1 (2026-12-15, gpt-6.2-sol · medium, 커밋 4454b605)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- [TP5402-01] 고쳐짐 · [0045_p5_402_w2.sql](packages/db/migrations/0045_p5_402_w2.sql:4) · `model.lib_changed`는 발행 목록, worker 처리기, DB CHECK 모두에서 비활성 상태이며 T-P5-404에서 함께 켜도록 명시했습니다.
- [TP5402-02] 고쳐짐 · [model-w2.openapi.json](packages/api-client/contract/fragments/model-w2.openapi.json:389) · 등록·해제의 403 예시에서 `detail.systemCode`를 제거했습니다.
- [TP5402-03] 고쳐짐 · [model-w2.ts](packages/rules/src/model-w2.ts:57) · `split`은 서브타입, `one`은 구분 속성, `each`는 슈퍼타입 PK를 요구합니다. 전제를 어기면 저장 계약은 422 `MODEL_SUBTYPE_INVALID`를 반환하고 변환 계획은 테이블을 생성하지 않습니다.

`dbcat-read.test.ts`의 `skipped` 3건은 관련 실행 경로의 diff를 근거로 수정 1과 main 병합의 회귀에서 제외했습니다. 테스트는 재실행하지 않았으며 junction 원인은 미확정입니다. 세션에서 지정 모델과 추론 수준은 확인할 수 없었습니다.

### 조정자 판정
- 통과 → 병합 034ec216, G4 통과(681 파일 · 11983건 — dbcat-read 실패 없음).
