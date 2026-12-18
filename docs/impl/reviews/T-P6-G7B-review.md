# T-P6-G7B 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 2026-12-19) — 커밋 1ff0f69e ~ cdb0ff64

치명 0 · 높음 4 · 중간 3 · 낮음 0

**[TP6G7B-01] 높음 · [store.ts:265](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/collab/src/store.ts:265) — 타입 매핑 수정과 교착 가능**

collab은 시스템 행을 `FOR SHARE`로 잡고 `types.rules` 공유 잠금을 기다립니다. 같은 시스템의 매핑 수정은 `types.rules` 배타 잠금을 잡고 시스템 행의 `FOR NO KEY UPDATE`를 기다립니다. 두 트랜잭션이 각자의 첫 잠금을 잡으면 PostgreSQL이 한쪽을 중단합니다. 작업자 보고의 잠금 순서 표에 매핑 수정 경로가 빠져 있습니다. [catalog.service.ts:210](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/api/src/catalog/catalog.service.ts:210) · [catalog.service.ts:566](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/api/src/catalog/catalog.service.ts:566)

**근거 및 수정** — T-P6-G7B §2의 교착 방지 요구에 맞춰, 타입을 쓰는 collab 저장은 `types.rules`를 시스템 행보다 먼저 획득하도록 순서를 맞추고 실제 매핑 수정 API와의 경합을 검증합니다.

**[TP6G7B-02] 높음 · [type-guard.ts:27](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/collab/src/type-guard.ts:27) — 도메인명으로 쓰는 중지 타입이 저장됨**

API의 `usedAnywhere`는 속성의 `type`과 `dom`을 모두 타입 사용으로 판정합니다. collab은 `type`만 수집합니다. 따라서 `type`이 비어 있고 `dom`에 중지 타입 축약명이 들어 있는 새 속성이나, `dom`만 그 값으로 바꾸는 편집은 해당 타입의 상태 조회와 공유 잠금을 건너뜁니다. 문서 검증은 두 칸 모두 문자열 또는 `null`을 허용합니다. [types.sql.ts:128](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/api/src/types/types.sql.ts:128) · [validate.ts:240](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/packages/model-doc/src/validate.ts:240)

**근거 및 수정** — T-P6-G7B §2에 따라 새로 쓰거나 되살린 `dom`도 수집하고, API와 같은 `parseDomName` 규칙으로 축약명을 판정해 저장 트랜잭션에서 재검사합니다.

**[TP6G7B-03] 높음 · [batch/tx.ts:184](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/collab/src/batch/tx.ts:184) — 시점 되돌리기가 중지 타입을 다시 저장함**

작업본에서 타입을 다른 값으로 바꾼 뒤, 이전 시점에만 남은 원래 타입을 중지할 수 있습니다. 그 시점으로 되돌리면 `checkpointApply`가 중지 타입을 다시 넣고, 묶음 트랜잭션이 `Store.saveBatch`를 거치지 않고 갱신을 기록합니다. [checkpoint-restore.ts:158](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/collab/src/batch/kinds/checkpoint-restore.ts:158) · [types.sql.ts:128](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/api/src/types/types.sql.ts:128)

**근거 및 수정** — T-P6-G7B §2의 중지 타입 저장 금지를 서버 묶음에도 적용합니다. 묶음이 새로 쓰는 타입을 수집하고, 같은 잠금 순서로 커밋 전에 판정한 뒤 `CONFLICT_STATE`와 `retired` 사유를 반환합니다.

**[TP6G7B-04] 높음 · [session.ts:870](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/web/src/pages/model/collab/session.ts:870) — 되살린 영역이 열린 탭에서는 계속 잠김**

편집 중 영역을 정리하면 web이 `area-gone` 잠금을 설정합니다. 이후 되살리기 또는 다시 사용으로 collab이 `areaClosed` 없이 `readOnly: false`를 보내도 web은 기존 잠금을 유지합니다. `blocked()`가 그 잠금을 계속 적용하므로 미확인 편집이 없던 탭에서도 새로고침 전까지 편집을 재개할 수 없습니다. [session.ts:438](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/web/src/pages/model/collab/session.ts:438)

**근거 및 수정** — D-194 결정 ②의 열린 연결 재판정에 맞춰, 쓰기가 다시 허용되면 깨끗한 세션의 영역 잠금을 풉니다. 미확인 편집이 있는 세션은 복구 사본을 보존하고, 정리 전에 막힌 편집이 자동 재전송되지 않도록 처리한 뒤 편집을 재개합니다.

**[TP6G7B-05] 중간 · [session.ts:870](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/web/src/pages/model/collab/session.ts:870) — 모르는 `areaClosed` 값도 탭을 잠금**

이전 collab이 필드를 생략하는 경우와 이전 web이 새 거절 코드를 일반 저장 실패로 처리하는 경우는 기존 흐름을 따릅니다. 새 web은 `areaClosed`의 참·거짓만 검사하므로 모르는 값도 영역 정리로 처리합니다. 디코더는 필드 값을 검증하지 않습니다. `readOnly: true`와 알려진 `off`·`deleted` 값이 함께 올 때만 영역 잠금을 걸고, 다른 값은 기존 `readOnly` 처리로 넘깁니다. [protocol.ts:156](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/packages/model-doc/src/protocol.ts:156)

**[TP6G7B-06] 중간 · [type-guard-g7b.test.ts:103](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/collab/test/integration/type-guard-g7b.test.ts:103) — 동시성 시험이 실제 API 잠금 순서를 검증하지 못함**

시험은 API 대신 직접 SQL로 중지 트랜잭션을 만들고, 1.5초 뒤 키를 구분하지 않고 대기 중인 자문 잠금을 셉니다. 저장이 먼저 잠금을 잡았을 때 실제 중지 API가 저장 결과를 읽고 `in_use`로 거절하는 경우도 빠져 있습니다. 고정 대기 대신 해당 세션의 `types.rules` 잠금 대기를 확인하고, 실제 API로 반대 순서와 매핑 수정 경합을 검증합니다. 경쟁 편집의 저장 ACK가 없다는 단언은 직접 확인합니다.

**[TP6G7B-07] 중간 · [model-p3cov.spec.ts:1663](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/e2e/behaviors/model-p3cov.spec.ts:1663) — 복구 사본에 미확인 편집이 들어 있는지 검증하지 않음**

`[BH-model-035][F-1837]` E2E가 활성화되어 정리 문구와 토스트를 확인합니다. 다만 복구 사본은 IndexedDB 키의 존재만 단언하므로, 방금 쓴 메모가 빠져도 통과합니다. 복구 사본을 읽어 메모 내용을 확인하고, 별도 연결로 서버 문서에 그 메모가 없는지 확인합니다.

`65d793bb..cdb0ff64` 14개 커밋을 읽기 전용으로 검토했고 `git diff --check`는 통과했습니다. 시험은 재실행하지 않았습니다. 작업자 보고에는 관련 API 통합 시험 결과가 없으며, 표준 `npm run typecheck`의 web 단계는 다른 체크아웃의 빌드 산출물을 참조해 실패했습니다. 임시 경로 설정을 사용한 web 타입 검사는 통과한 것으로 보고됐습니다.

치명 0 · 높음 4 · 중간 3 · 낮음 0
- 조정자 판정: 막는 실패 = 01 ~ 04(높음) → 수정 1(opus medium, 05는 4번과 함께 고쳐도 됨). 05 ~ 07 → F-1932 ~ F-1934(중간).
