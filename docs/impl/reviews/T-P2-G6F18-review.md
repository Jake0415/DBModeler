치명 0 · 높음 1 · 중간 2 · 낮음 1

**결과 `failed`** — T-P2-G6F18 커밋 `3439f75f` 리뷰

**[TPG6F18-01] 높음 · `model-imports.openapi.json:4263`**  
**문제** `stdEst.pend` 계약은 사전이 기관 전체에 공개된다는 이유로 결재 중인 문서 수를 열람 필터 없이 집계하도록 설명합니다. 문서 번호나 제목이 없어도 호출자가 볼 수 없는 신청의 존재가 건수에 반영됩니다.  
**근거** 설계 §13.2는 집계에도 문서 열람 필터를 요구합니다. 진행 중인 사전 신청은 신청자와 결재선만 볼 수 있습니다. [계약 조각](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f18/packages/api-client/contract/fragments/model-imports.openapi.json:4263) · [설계 §13.2](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f18/docs/arch/01-backend-architecture-v1.md:325) · [열람 판정](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f18/packages/rules/src/access.ts:175)  
**제안** `pend`는 호출자가 볼 수 있는 진행 중 단어·용어 추가 신청만 세도록 계약에 명시합니다.

**[TPG6F18-02] 중간 · `approval-model.ts:91`**  
**문제** 묶음이 없는 옛 기록은 정상 통과합니다. 다만 묶음 합만 어긋나도 제출 메타 전체가 `null`이 되어 유효한 `block`, `warn`, `rulesVer`와 표준율·비교 수까지 표시에서 빠집니다.  
**근거** 묶음은 작업 지시 1번의 선택 필드입니다. 파서가 묶음 불일치를 메타 전체의 실패로 처리하고, 상세 응답이 그 결과를 그대로 사용합니다. [파서](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f18/packages/domain/src/approval-model.ts:91) · [상세 응답 매핑](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f18/packages/domain/src/approval-model.ts:159)  
**제안** 기본 집계가 유효하면 보존하고, 검증에 실패한 묶음만 생략합니다.

**[TPG6F18-03] 중간 · `catalog.openapi.json:1581`**  
**문제** `noEditor` 설명이 `areasCreate` 응답과 `area.create` 호출자로 노출을 제한하면서, 해당 역할을 DA와 Admin으로만 적어 담당 시스템의 모델러를 빠뜨렸습니다.  
**근거** `PERMS`는 `area.create`를 `modeler`, `da`, `admin`에게 허용합니다. [계약 조각](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f18/packages/api-client/contract/fragments/catalog.openapi.json:1581) · [권한표](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f18/packages/rules/src/perms.ts:38)  
**제안** 계약의 대상 조건을 `area.create` 권한으로 표현합니다.

**[TPG6F18-04] 낮음 · `g6f18-contract.test.ts:102`**  
**문제** 옛 요청 호환성 단언은 시험 객체에 `area` 키가 없다는 사실만 확인합니다. 그 요청을 실제 `ApprovalCreate` 스키마가 받아들이는지는 확인하지 않습니다.  
**근거** UUID 시험은 `area`만 떼어 검증합니다. [계약 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f18/packages/api-client/test/g6f18-contract.test.ts:94)  
**제안** 기존 정상 요청 예시를 `area` 없이 전체 스키마에 넣어 검증합니다.

`0019`의 기존 행 보존과 되돌리기 SQL, `docId`·`reviewDocId`의 열람 조건, `ApprovalCreate.area`의 동일 오류 계약, 영역이 있는 사전 문서의 열람 판정 단언을 확인했습니다. `stdEst`의 최대 5개와 50% 미만 경고는 목업과 일치합니다. 수정된 기존 시험 2건은 필드 목록만 갱신했습니다.

`git diff --check`에서 이상이 없었고, 변경된 계약 스키마 9개가 내보낸 OpenAPI와 일치했습니다. 생성 명령과 시험은 실행하지 않아 생성물 재현성과 런타임 결과는 미확인입니다.