치명 0 · 높음 3 · 중간 2 · 낮음 0

**[TP2406k-01] 높음 · [model-checkpoints.openapi.json:1525](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406k/packages/api-client/contract/fragments/model-checkpoints.openapi.json:1525)**  
문제: `minItems: 1`이 두 모드에 적용되어 전체 되돌리기의 `keys: []` 요청도 거부합니다. 계약 시험도 공통 하한을 1로 고정합니다.  
근거: T-P2-406k 지시서 168줄은 `all`에서 `keys`를 무시하고 빈 배열을 허용하며, `pick`에서만 빈 배열을 `VALIDATION_REQUIRED_SELECT`로 처리합니다.  
제안: 모드별로 하한을 적용하고 `all`의 빈 배열 허용, `pick`의 빈 배열 거부, 20,000개 상한을 계약 시험에 추가합니다.

**[TP2406k-02] 높음 · [model-checkpoints.openapi.json:503](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406k/packages/api-client/contract/fragments/model-checkpoints.openapi.json:503)**  
문제: `confirmed`의 변경자 조회에 이전 버전의 확정본 순번을 사용하도록 설명합니다. 이전 버전이 400에서 확정되고 현재 버전에 1~20번 편집이 있으면, 이 설명대로 구현한 조회는 현재 버전의 변경자를 모두 누락합니다. 화면에서 동료가 바꾼 항목이 기본 선택에 남을 수 있습니다.  
근거: T-P2-406k 지시서 167줄은 `confirmed` 기준을 0으로 정합니다. 설계 §13.1 309~310줄은 동료가 바꾼 항목을 표시하고 기본 해제하도록 요구합니다.  
제안: operation 설명과 `fromSeq`를 0으로 맞추고, 이전 확정본 순번이 현재 작업본 순번보다 큰 사례를 추가합니다.

**[TP2406k-03] 높음 · [model-checkpoints.openapi.json:713](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406k/packages/api-client/contract/fragments/model-checkpoints.openapi.json:713)**  
문제: 동일 키·동일 본문 재요청에 `replayed: true`를 보장하지만, 명시된 공용 멱등 인터셉터는 최초 응답 본문을 그대로 반환합니다. 최초 응답이 예시처럼 `replayed: false`라면 공용 멱등 경로의 두 번째 응답도 `false`입니다.  
근거: `05-api-contract.md` §1과 `idempotency.interceptor.ts` 180~183줄.  
제안: 공용 멱등 응답과 `request_key`로 DB에서 복구한 응답의 `replayed` 의미를 구분하고 두 경로를 시험합니다.

**[TP2406k-04] 중간 · [model-checkpoints.openapi.json:16](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406k/packages/api-client/contract/fragments/model-checkpoints.openapi.json:16)**  
문제: 목록 설명과 예시는 기존 행의 `stats: null`을 그대로 반환하도록 안내합니다. 마이그레이션 직후 기존 시점들의 요약 개수가 비게 됩니다.  
근거: T-P2-406k 지시서 165줄은 현재 페이지에서 `stats`가 null인 기존 행만 상태를 풀어 개수를 계산하도록 요구합니다.  
제안: 목록 설명과 기존 행 예시에 계산된 요약을 반영합니다.

**[TP2406k-05] 중간 · [checkpoint-restore.integration.ts:131](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406k/packages/db/test/integration/checkpoint-restore.integration.ts:131)**  
문제: 읽기 전용 권한 시험이 앞 시험에서 삽입한 `request_key` 두 건에 의존합니다. 해당 시험만 골라 실행하면 권한이 올바른 DB에서도 건수 단언이 실패합니다.  
근거: 118·124줄에서 두 행을 삽입하며, 공통 준비 단계의 기존 행은 `request_key`가 null입니다.  
제안: 읽기 전용 시험에서 조회할 행을 직접 준비하고 해당 키의 조회 결과를 단언합니다.

**outcome `failed`** · 막는 지적 3건. 지정된 diff를 정적으로 검토했습니다. 0015는 기존 행을 보존하며, 스냅샷과 journal 연결이 일치합니다. `git diff --check`는 통과했습니다. 단위·통합 시험과 `api:check`는 실행하지 않았습니다.