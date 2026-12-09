치명 0 · 높음 3 · 중간 2 · 낮음 1

**outcome `failed`** · `Jake0415/t-p2-g6f12`의 `9017ff8...0f9f969` 정적 리뷰. 테스트는 미실행.

[TPG6F12-01] 높음 · `packages/api-client/contract/fragments/model-work.openapi.json:598`  
**문제** `tables`가 항상 현재 버전의 엔터티 수를 반환하도록 정의되어 있습니다. 이 계약대로 구현하면 결재선 밖 조회자에게도 제출본의 테이블 수가 노출됩니다.  
**근거** 설계 §13.2, 324~325줄은 집계에도 같은 열람 필터를 적용합니다. 목업 `system.html:115`는 `areaView`로 세며, `app.js:1686`은 제출본을 볼 수 없는 사용자에게 마지막 확정본 또는 빈 모델을 반환합니다. `reviewStep`과 `submittedAt`은 화면 표시용 단계와 시각입니다.  
**제안** 호출자가 열람할 수 있는 모델을 기준으로 `tables`를 계산하도록 명시하고, 같은 결재 중 영역을 신청자와 결재선 밖 조회자가 각각 조회하는 사례를 G6F12b에 넘기세요.

[TPG6F12-02] 높음 · `packages/db/migrations/0017_work_state.sql:12`  
**문제** `work_st = NULL`, `work_rev = 1`, `work_start_at`에 값이 있는 행을 제약이 허용합니다. `workOfRow`는 이 행을 기록 없음으로 읽으므로 저장된 리비전이 조회와 경합 판정에서 사라집니다.  
**근거** 기록 없음 분기는 `FALSE`, 기록 있음 분기는 `NULL`이 되어 PostgreSQL `CHECK`를 통과합니다. 통합 시험 120~121줄은 리비전과 시작일을 따로 틀리게 넣는 경우만 확인합니다.  
**제안** 기록 있음 분기에 `work_st IS NOT NULL`을 추가해 SQL·스키마·스냅숏을 맞추고, 두 칸을 함께 넣은 행이 `23514`로 거절되는 사례를 추가하세요.

[TPG6F12-03] 높음 · `packages/rules/src/work-state.ts:112`  
**문제** `workTouch`는 버전이 `edit`이고 기록이 없으면 새 기록을 반환합니다. 영역의 보관·삭제 여부를 받지 않아 자동 기록 경로에서 F3-01을 적용할 수 없습니다.  
**근거** 목업 `app.js:719`는 첫 저장 때 `workSet`을 부르며, 714줄에서 보관·삭제·잠금을 모두 검사합니다.  
**제안** 자동 기록에도 `canSetWork` 판정을 재사용하고, `[BH-model-534]` 시험에서 정상 첫 저장과 보관·삭제 거부를 확인하세요.

[TPG6F12-04] 중간 · `packages/api-client/contract/fragments/model-work.openapi.json:380`  
**문제** 응답 스키마가 `todo`인 저장 기록, 완료일·완료자가 빠진 `done`, 완료 칸이 붙은 `doing`을 허용합니다. 489줄의 `WorkLockedConflict`도 `LOCK_HELD`와 `reason: confirmed`처럼 판정 함수가 만들지 않는 조합을 허용합니다.  
**근거** 작업 지시서 15~20줄, 목업 `app.js:716`, 조각 16줄의 분기 정의. 현재 시험은 올바른 조합의 통과를 주로 확인합니다.  
**제안** 상태별 완료 칸과 잠금 코드별 `reason`·`state` 조합을 스키마에 반영하고, 틀린 조합이 거절되는지 확인하세요.

[TPG6F12-05] 중간 · `packages/api-client/contract/fragments/model-work.openapi.json:432`  
**문제** `expectRev` 스키마는 상한 없는 정수를 허용하지만 `checkWorkSetBody`는 안전 정수만 받습니다. `9007199254740992`는 스키마를 통과하고 런타임 검사에서는 거절됩니다.  
**근거** `packages/domain/src/work-state.ts:77`과 조각 시험의 요청 검증 동등성 조건.  
**제안** 스키마에 안전 정수 상한을 명시하고 상한과 바로 다음 값을 시험하세요.

[TPG6F12-06] 낮음 · `packages/api-client/contract/fragments/model-work.openapi.json:172`  
**문제** 403 예시의 “모델러만” 문구가 업무 담당자에게도 허용되는 `model.edit` 권한과 맞지 않습니다.  
**근거** `packages/rules/src/perms.ts:37`의 `modeler`·`biz` 및 시스템 범위.  
**제안** operation 설명과 403 문구를 모델 편집 권한 기준으로 맞추세요.

목업의 상태·배지·칩 문구, 잠금 우선, 엔터티 기반 작업 중 추정, 시작일 유지와 완료 칸 정리를 확인했습니다. `planWorkSet`은 기록 없음에 rev 0을 쓰고, 현재 rev로 같은 상태를 요청하면 200 경로를, 이전 rev로 다시 보내면 409 경로를 선택합니다. 조각의 C1~C13 구조와 기존 403 코드, 404·409 응답을 대조했습니다. 0017은 칸 5개와 제약 하나를 추가하며 스냅숏·저널 순서 및 되돌리기 SQL이 맞습니다. 통합 시험은 실제 PostgreSQL에서 적용·되돌리기를 검증하도록 구성되어 있습니다.