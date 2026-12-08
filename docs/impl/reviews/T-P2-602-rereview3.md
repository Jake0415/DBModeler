치명 0 · 높음 1 · 중간 2 · 낮음 0

T-P2-602 재리뷰 3 · `88a5b4b...ab2a417` · `outcome: failed`

**[TP2602-R3-01] 높음(회귀) · [submit-flow.ts:69](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602/apps/api/src/model-versions/submit-flow.ts:69)**  
문제 — 이어받기와 freeze RPC가 성공한 뒤 고정 기록 트랜잭션이 실패하면, 새 키가 DB에 남습니다. collab에 `unfreeze`를 보내도 DB 행이 고정의 근거이므로 편집이 다시 잠길 수 있고, 다른 키의 신청은 만료까지 409를 받을 수 있습니다.  
근거 — `takeOver`가 고정 키를 별도 트랜잭션에서 먼저 교체합니다. `record` 실패 분기는 DB 해제 없이 RPC만 호출합니다. D-040 결정 ①과 백엔드 설계 §13.1은 실패 시 DB 고정 해제를 요구합니다.  
제안 — 고정 기록 실패 시 현재 시도가 소유한 DB 고정을 조건부로 해제하고, `taken`이면 `unfreeze`를 생략하세요. 이어받기 이후 기록 실패를 시험해 DB 칸과 collab 편집 잠금이 모두 풀리는지 확인하세요.

**[TP2602-R3-02] 중간(후속) · [model-versions.service.ts:330](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602/apps/api/src/model-versions/model-versions.service.ts:330)**  
문제 — 원자 교체는 기존 만료 시각을 보존하지만, 직후 `recordFreeze`가 현재 서버의 TTL로 다시 계산합니다. 중단과 재시도 사이에 TTL 설정이 바뀌면 같은 고정의 만료가 앞당겨지거나 연장됩니다.  
근거 — F-548 이어받기 UPDATE는 `freeze_key`만 변경합니다. `recordFreeze`는 collab이 반환한 기존 `frozen_at`에 현재 `this.ttlSec`을 적용합니다.  
제안 — 이어받은 고정의 기록 단계에서도 DB에 저장된 만료 시각을 유지하고, TTL이 달라진 재시도를 시험하세요.

**[TP2602-R3-03] 중간(후속) · [model-versions.test.ts:131](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602/apps/api/test/integration/model-versions.test.ts:131)**  
문제 — 가짜 RPC는 버전 행이 없을 때 unfreeze에 `not_frozen`을 반환하고, 만료된 DB 고정도 계속 유효한 것으로 처리합니다.  
근거 — 실제 602c `FreezeService`는 버전이 없으면 `not_found`를 반환하고, freeze 요청에서 만료된 고정을 조건부로 정리한 뒤 DB를 다시 읽습니다.  
제안 — 가짜 RPC의 버전 부재·만료 응답을 실제 계약에 맞추세요.

**이전 지적 TP2602-R2-01 해결.** 키 교체 중 DB 고정 칸이 유지됩니다. 끼워 넣기 시험은 다른 사용자와 다른 키 요청이 각각 409를 받고 RPC를 호출하지 않음을 단언합니다. 이전 시도의 해제가 `taken`을 반환하면 검증·커밋 실패 분기에서 unfreeze를 생략하며, 이어받은 뒤 freeze RPC가 실패하면 자기 키로 DB 해제를 시도합니다.

실제 `startCollab`과 HTTP 프록시를 쓰는 네 시험에 정상 커밋, 422 해제, 503 해제, 이어받기 단언이 있으며 코드와 통합 설정에서 건너뛰기 조건은 확인되지 않았습니다. 422의 `not_frozen` 허용은 동일 키의 해제 호출과 새 키의 실제 고정 성공을 함께 확인하므로 해제 실패를 가리지 않습니다. API 시험은 `apps/collab/src`를 직접 가져옵니다.

`git diff --check`는 통과했습니다. OpenAPI와 생성 클라이언트는 병합 커밋 `88a5b4b`와 동일합니다. 읽기 전용 범위에서 `api:verify`와 통합 시험 실행은 생략했습니다.