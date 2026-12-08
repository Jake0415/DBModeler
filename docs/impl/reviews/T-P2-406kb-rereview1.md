치명 0 · 높음 2 · 중간 1 · 낮음 0

- **TP2406kb-01 안 고침.** 시점 ID 정규형·mode·keys·baseSeq의 SHA-256을 `audit.after.fp`에 싣고, 공용 멱등 기록 없이 묶음을 복구할 때 지문이 같으면 `200 replayed`, 다르거나 감사 행이 없으면 `409 CONFLICT_DUPLICATE`를 반환한다. 선택 키의 순서와 중복에 따라 지문이 달라지는 문제가 남았다. [복구 분기](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kb/apps/api/src/model-checkpoints/model-checkpoints.service.ts:249)
- **TP2406kb-02 고침.** `res.text()`가 끝날 때까지 기한을 유지한다. 본문 지연 시 `unknown(timeout)`으로 분류하고, 되돌리기는 `request_key`로 커밋을 확인해 `200 replayed` 또는 `503 SERVER_UNAVAILABLE`을 반환한다. 두 경로를 단언하는 통합 시험이 추가됐다. 별도의 오류 응답 회귀는 아래에 기록했다. [본문 읽기](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kb/apps/api/src/model-imports/collab-apply.client.ts:51) · [통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kb/apps/api/test/integration/model-checkpoints.test.ts:374)

**[TP2406kb-R1-01] 높음 · checkpoints-core.ts:137**  
문제 — 공용 멱등 기록이 사라진 뒤 같은 항목을 `['e1', 'a1']`에서 `['a1', 'e1', 'e1']`로 보내면 `200 replayed` 대신 `409 CONFLICT_DUPLICATE`가 반환된다.  
근거 — 재리뷰 지시의 키 정렬·중복 기준. 본문 검사는 `pick` 키 배열을 그대로 넘기고 지문은 그 배열을 직렬화한다. [지문 계산](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kb/apps/api/src/model-checkpoints/checkpoints-core.ts:137) · [본문 검사](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kb/packages/domain/src/checkpoint-restore.ts:99)  
제안 — 지문 계산 전에 선택 키의 중복을 제거하고 정렬한다. 순서와 중복만 바꾼 재시도가 `200 replayed`인지 단언한다.

**[TP2406kb-R1-02] 높음 · collab-apply.client.ts:56**  
문제 — collab이 `423` 등 실패 상태 헤더를 보낸 뒤 기한 전에 연결을 끊으면, 기존 `failed(status)`가 `unknown(network)`으로 바뀐다. 복구할 커밋이 없으면 가져오기는 `409 CONFLICT_STATE`, 되돌리기는 `503 SERVER_UNAVAILABLE`로 바뀐다. 기존 응답은 `500 SERVER_INTERNAL`과 `detail.collabStatus`였다.  
근거 — 수정 지시 02의 기존 호출 회귀 방지 기준과 §406kb 할 일 5의 실패 매핑. 변경 전에는 본문 읽기 오류에도 수신한 실패 상태를 전달했다. [어댑터](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kb/apps/api/src/model-imports/collab-apply.client.ts:56) · [가져오기 결과 처리](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kb/apps/api/src/model-imports/model-imports.service.ts:358)  
제안 — 기한 초과는 결과 불명으로 처리하고, 기한 전 본문 읽기 오류에는 기존 상태별 분류를 유지한다.

**[TP2406kb-R1-03] 중간 · checkpoints-core.test.ts:79 · 후속**  
문제 — 기존 `buildRestoreRequest` 단위 시험 세 곳의 공통 입력에 새 필수 필드 `fingerprint`가 빠졌다.  
근거 — 구현에서 `fingerprint`를 필수로 선언했지만 시험의 `base`는 갱신되지 않았다. [시험 입력](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kb/apps/api/test/model-checkpoints/checkpoints-core.test.ts:79) · [입력 타입](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kb/apps/api/src/model-checkpoints/checkpoints-core.ts:147)  
제안 — 공통 입력에 지문을 넣고 `audit.after.fp`에 전달되는지 단언한다.

`outcome = failed` · 막는 실패 2건. `074ea6e...ea3423a` 정적 검토와 `git diff --check`를 수행했다. 시험은 실행하지 않았으며, 실제 collab의 감사 지문 저장과 트랜잭션 동작은 406kc 병합 후 확인 범위다.