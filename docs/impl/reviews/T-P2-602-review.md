치명 0 · 높음 6 · 중간 3 · 낮음 0

**T-P2-602 리뷰 결과 `failed`** · `a6a704e...d5b6d33` · `Jake0415/t-p2-602`

[TP2602-01] 높음 · `apps/api/src/model-versions/model-versions.service.ts:288`  
문제 — `expectedRev`는 고정 전 한 번만 검사합니다. 그사이 다른 신청이 접수됐다가 회수되면, 버전이 다시 `edit`라는 이유로 이전 리비전의 요청이 진행됩니다. 커밋에서도 키만 확인해 만료된 고정 행이 정리되기 전에는 사용할 수 있습니다.  
근거 — 설계 §13.1, D-040 ③, `ModelSubmitRequest.expectedRev`의 낙관적 잠금 계약.  
제안 — 고정 기록과 최종 커밋에서 리비전을 검사하고, 커밋 시 고정 순번·해시·만료 시각도 확인하세요. 회수와 고정 만료가 끼어들면 사본·결재 행이 생기지 않는지 단언하세요.

[TP2602-02] 높음 · `apps/api/src/model-versions/model-versions.service.ts:251`  
문제 — HTTP 멱등 키는 사용자별이지만 collab 고정과 DB 해제는 원문 키를 공유합니다. 두 모델러가 같은 키를 쓰면 별도 신청이 같은 고정으로 처리되고, 한쪽 실패가 다른 쪽의 고정을 풀 수 있습니다.  
근거 — 설계 §13.1의 중복 제출 제어, `idempotency.interceptor.ts:168`, T-P2-602c §2–3의 동일 키 pin/unpin 계약.  
제안 — HTTP 키는 유지하고 내부 고정의 소유권을 사용자와 신청 시도로 구분하세요. 같은 버전에 두 사용자가 동시에 신청하는 시험에서 한 요청의 실패가 다른 요청의 고정을 해제하지 않는지 확인하세요.

[TP2602-03] 높음 · `apps/api/src/openapi/document.ts:70`  
문제 — 내보내기가 신청 422와 다음 버전 시작 409를 공용 `ApiError`로 덮어씁니다. 생성된 클라이언트에서 검수 상세와 상태 충돌·멱등 키 충돌을 계약대로 구분할 타입이 사라집니다.  
근거 — 계약 조각의 `ModelCheckBlockedError`(473행), `ModelNextVersionConflict`(1194행)와 `types.gen.ts:3461`, `:3598`. 계약 시험은 성공 응답의 스키마를 비교합니다.  
제안 — 명시된 오류 스키마를 내보내기에 보존하고 생성물을 갱신하세요. 두 오류 응답의 스키마도 계약 시험에 포함하세요.

[TP2602-04] 높음 · `apps/api/src/approvals/model-effects.ts:71`  
문제 — 최종 승인 트랜잭션 안에서 사전 조회 SQL이 실패하면 `runModelCheck`가 예외를 잡아도 PostgreSQL 트랜잭션은 실패 상태입니다. 이어지는 `recheck_fail` 이력과 감사 삽입도 실패해 계약의 409를 반환하지 못합니다.  
근거 — T-P2-602 지시서 2번, `model-check.ctx.ts:83`, `approvals.service.ts:427`.  
제안 — 재검사 SQL을 세이브포인트로 감싸 문장 오류를 복구한 뒤 이력과 감사를 기록하세요. SQL 실패 시 409와 이력·감사 행, 기존 단계·리비전을 확인하세요.

[TP2602-05] 높음 · `apps/api/src/model-versions/model-versions.service.ts:124`  
문제 — 확정본 목록은 연결 문서를 `done`으로 제한하고 사본 상세는 해당 제한을 두지 않습니다. 동일 확정 사본에 열람 가능한 회수·반려 문서가 연결돼 있으면 두 API가 서로 다른 `docId`를 반환할 수 있습니다.  
근거 — T-P2-602 지시서 F-449와 `modelVersionsGetSnapshot` 계약의 ‘연결 문서 중 열람 가능한 최신 문서’ 규칙.  
제안 — 확정본 목록과 상세에 동일한 문서 선택 규칙을 적용하고, 서로 다른 종료 상태의 연결 문서로 두 응답을 대조하세요.

[TP2602-06] 높음 · `apps/api/src/model-versions/model-versions.service.ts:353`  
문제 — 시스템에 사용자 지정 타입 매핑이 있어도 불변 사본의 `typeRulesVer`는 항상 `0`으로 기록됩니다. 제출 시점에 어떤 타입 규칙 판이 적용됐는지 사본에서 확인할 수 없습니다.  
근거 — T-P2-602 지시서 1번 ⑥, 설계 §13.7, `modelVersionsSubmit` 계약, `outputs.service.ts:144`의 타입 매핑 판 규칙.  
제안 — 제출에 적용한 시스템 타입 매핑 리비전을 사본에 저장하고, 사용자 지정 매핑으로 신청한 결과를 DB 행에서 확인하세요.

[TP2602-07] 중간 · `apps/api/src/model-versions/model-versions.service.ts:94`  
문제 — 신청 실패 감사가 기본값 `ok`로 저장되고, 신청 감사의 `sysCode`는 항상 `null`입니다.  
근거 — 설계 §13.6의 감사 결과·시스템 범위 요건과 `packages/db/src/audit.ts:128`.  
제안 — 실패 감사에 결과를 지정하고, 모델 감사 행에 대상 시스템 코드를 기록하세요.

[TP2602-08] 중간 · `apps/api/src/model-versions/model-versions.service.ts:223`  
문제 — 다음 버전 생성 중 감사 삽입이 실패하면 실제 응답은 `SERVER_AUDIT_FAILED`지만, 해당 코드가 조각과 생성물의 `x-errors`에 없습니다.  
근거 — `model-versions.service.ts:96`, `model-versions.controller.ts:69`, `modelVersionsStartNext` 계약.  
제안 — 감사 실패 경로와 조각·생성물의 오류 코드 목록을 일치시키세요.

[TP2602-09] 중간 · `apps/api/test/integration/model-versions.test.ts:437`  
문제 — 시험 제목에 결재 공백 409가 있으나, 담당자 공백을 만들거나 그 응답을 단언하는 단계가 없습니다.  
근거 — T-P2-602 지시서 1번 ⑥과 시험 계획 §0의 사례별 단언 기준.  
제안 — 결재 공백에서 409 `CONFLICT_STATE`, 고정 해제, 사본·결재 행 미생성을 확인하세요.

정적 대조에서 정상 신청 시험은 결재·버전·사본·감사·outbox 행을 단언했고, 명시적 건너뛰기는 발견하지 않았습니다. 가짜 RPC는 DB 고정 칸이 비면 메모리 고정을 지우며, 지연 응답 시험은 pin 전에 멈춥니다. 602c의 pin 이후 응답 지연과 `submit` 체크포인트 경로는 병합 후 연동 시험에서 확인할 항목입니다.

읽기 전용으로 검토했습니다. 시험은 실행하지 않았으며 `git diff --check`는 통과했습니다.