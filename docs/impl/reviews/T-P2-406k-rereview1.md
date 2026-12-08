치명 0 · 높음 0 · 중간 0 · 낮음 1 — 통과

- **TP2406k-01 고침.** OpenAPI의 `keys`는 `minItems: 0`, `maxItems: 20000`이다. 도메인 시험은 `all`의 빈 목록 허용과 전달된 키 무시, `pick`의 빈 목록에 대한 `VALIDATION_REQUIRED_SELECT`, 두 모드의 20,001개 거부를 단언한다. [OpenAPI 조각](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406k/packages/api-client/contract/fragments/model-checkpoints.openapi.json:1550) · [도메인 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406k/packages/domain/test/checkpoint-restore.test.ts:67)
- **TP2406k-02 고침.** `checkpointChangesFromSeq`와 OpenAPI 설명이 `confirmed`의 `fromSeq`를 0으로 정한다. 계약 시험은 이전 확정본 순번 400보다 현재 작업본 순번이 작은 예시에서 변경자 목록이 비어 있지 않은지 확인한다. 예시의 `toSeq`는 20이다. [도메인 함수](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406k/packages/domain/src/checkpoint-restore.ts:106) · [계약 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406k/packages/api-client/test/model-checkpoints-fragment.test.ts:128)
- **TP2406k-03 고침.** 공용 인터셉터는 같은 `Idempotency-Key` 재요청에 첫 응답 본문을 그대로 반환한다. `replayed: true`는 같은 사람과 키로 생성한 `request_key`를 사용해 이미 커밋된 묶음을 DB에서 복구한 응답에 해당한다. 수정된 계약은 406kb의 결과 불명 복구 절차와 API 계약 §1에 부합한다. [406kb 지시서](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406k/docs/impl/specs/T-P2-406k.md:168) · [API 계약 §1](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406k/docs/arch/05-api-contract.md:31)

**[TP2406k-R1-01] 낮음 · 후속 · [model-checkpoints-fragment.test.ts:90](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406k/packages/api-client/test/model-checkpoints-fragment.test.ts:90)**  
문제 · 계약 시험이 `applied`와 `recovered` 예시의 이름을 확인하지만, 두 예시의 `replayed` 값이 뒤바뀌어도 검출하지 못한다.  
근거 · 수정 1 지시서는 두 경로를 계약 시험에서 구분하도록 요구한다. 현재 예시의 값은 각각 `false`, `true`로 올바르다.  
제안 · 두 예시의 `replayed` 값을 각각 단언한다.

`outcome: succeeded` · 막는 실패 0건. `2e9e365...26d500d`를 정적으로 검토했고 `git diff --check`는 통과했다. 테스트는 실행하지 않았다.