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

## 재리뷰 1(gpt-6.2-sol medium, 2026-12-19) — 수정 1 커밋 b695d3b0 · 9b401c6b · 8a931e40

치명 0 · 높음 3 · 중간 1 · 낮음 0

T-P6-G7B 재리뷰 1 · `Jake0415/t-p6-g7b` · `cdb0ff64..8a931e40`

**[TP6G7B-RR1-01] 높음 · 도메인만 수정해도 기존 중지 축약명 때문에 저장이 거절됨** [type-guard.ts:81](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/collab/src/type-guard.ts:81)

`type` 또는 `dom` 한 칸만 바뀌어도 두 칸을 모두 새 사용으로 판정합니다. D-110에 따라 타입을 옮긴 후에도 기존 속성에는 옛 축약명이 남습니다. 이 속성에서 도메인만 지우면 그대로 남은 `type` 때문에 `CONFLICT_STATE`가 발생합니다. T-P6-G7B §2에 맞춰 기존 속성에서는 바뀐 칸만 검사하고, 새로 만들거나 되살린 속성에서는 두 칸을 모두 검사하세요. [D-110 §결정 1](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/docs/impl/decisions/D-110-p3-401-types.md)

**[TP6G7B-RR1-02] 높음 · 이전 collab이 요청을 받으면 중지 타입을 되살릴 수 있음** [model-checkpoints.service.ts:228](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/api/src/model-checkpoints/model-checkpoints.service.ts:228)

새 API는 이전과 같은 되돌리기 요청을 보내고, 중지 타입 판정은 새 collab 트랜잭션에서만 실행됩니다. 따라서 혼합 배포 중 이전 collab이 요청을 받으면 이전 시점에 남은 중지 타입이 저장될 수 있습니다. T-P6-G7B §2의 저장 보장을 유지하려면 해당 요청을 가드가 있는 collab에만 보내거나, 배포 중 이전 collab으로 향하는 되돌리기 트래픽을 차단하세요. 새 collab의 422 응답은 기존 `rejected` 응답 형식에 맞아 이전 API와 web에서도 일반 거절로 처리됩니다. [tx.ts:117](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/collab/src/batch/tx.ts:117)

**[TP6G7B-RR1-03] 높음 · 후속 쓰기 허용 알림이 수동 재시도 차단을 해제함** [session.ts:896](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/web/src/pages/model/collab/session.ts:896)

미확인 편집이 있는 탭에서 영역을 되살리면 첫 `readOnly: false` 알림은 잠금을 풀고 `saveFailed`로 송신을 막습니다. 이후 collab이 버전 상태를 다시 알리면 같은 조건에서 `saveFailed`가 풀립니다. 보류된 프레임이 있으면 `pump()`가 사용자의 **다시 시도** 없이 전송합니다. 영역 복구로 보관한 편집에는 일반 상태 알림과 독립적인 송신 차단을 두고, 쓰기 허용 알림이 두 번 와도 보류 프레임이 전송되지 않는지 검증하세요. [수정 1 지시서 §수정 항목 4](/D:/project/DBModeler/docs/impl/specs/T-P6-G7B-fix1.md)

**[TP6G7B-RR1-04] 중간 · 후속 · 논리 타입 후보가 없는 저장도 공유 잠금을 기다림** [store.ts:266](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/collab/src/store.ts:266)

기존 저장은 `[A-Z]{1,3}` 형식의 축약명만 잠금 대상으로 삼았습니다. 수정 후에는 `VARCHAR` 같은 물리 타입 문자열만 있어도 `types.rules`를 기다립니다. 타입·도메인 변경이 전혀 없는 저장은 잠금을 건너뜁니다. 잠금 전에 논리 타입 축약명과 해석 가능한 도메인명 후보를 걸러내고, 배타 잠금 중 물리 타입만 바꾼 저장이 진행되는지 확인하세요. 대기 시간은 재측정하지 않았습니다.

**이전 지적 판정**

| ID | 결과 |
|---|---|
| TP6G7B-01 | 해결. 저장과 가드 적용 서버 묶음은 `types.rules` 공유 잠금을 시스템·영역·버전 행보다 먼저 잡습니다. 시스템 등록은 별도 자문 잠금 `catalog.systems`를 먼저 잡지만, 검토한 collab 경로는 그 잠금을 요청하지 않습니다. 공유 잠금은 커밋·롤백 시 해제됩니다. |
| TP6G7B-02 | 해결. `dom` 단독 변경도 `parseDomName`을 거쳐 판정합니다. 기존 축약명을 다시 검사하는 회귀는 RR1-01입니다. |
| TP6G7B-03 | 부분 해결. 새 collab에서는 422 `type_retired` → API 409 `CONFLICT_STATE`의 `retired` → 되돌리기 창 안내가 연결됩니다. 이전 collab이 요청을 받는 배포 조합은 RR1-02가 남습니다. |
| TP6G7B-04 | 부분 해결. 미확인 편집이 없는 탭은 편집을 재개합니다. 미확인 편집이 있는 탭에는 RR1-03이 남습니다. |
| TP6G7B-05 | 해결. `readOnly: true`와 함께 온 `off`·`deleted`만 영역 정리로 처리합니다. |

`git diff --check`와 collab·web 단위 테스트 3개 파일의 129건이 통과했습니다. API 단위 테스트는 임시 디렉터리 생성이 `EPERM`으로 거부되어 실행되지 않았습니다. DB 통합 테스트와 E2E는 작업자 보고를 확인했으며 이번 재리뷰에서 다시 실행하지 않았습니다.

치명 0 · 높음 3 · 중간 1 · 낮음 0
- 조정자 판정: 01 · 02 · 05 해결. RR1-01(수정 1 회귀) · RR1-03(04 미해결) → 수정 2(opus medium). RR1-02(옛 collab 혼합 배포)는 막지 않음 → F-1944(중간) — 설치 묶음(compose)이 api · collab을 한 릴리스로 함께 올려 혼합 배포 조합이 생기지 않는다. RR1-04 → F-1945(중간).

## 재리뷰 2(gpt-6.2-sol medium, 2026-12-19) — 수정 2 커밋 d35ff60c · 2e443350 · 274e84bc

치명 0 · 높음 1 · 중간 0 · 낮음 0

**[TP6G7B-RR2-01] 높음 · 영역을 두 번째로 복구하면 같은 탭에서 새 편집이 저장되지 않음** [session.ts:888](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/web/src/pages/model/collab/session.ts:888)

- **문제** 첫 영역 복구 뒤 지연된 ACK가 도착해 미확인 편집이 0건이 되어도 `restoreHold`가 남습니다. 영역을 다시 정리하고 복구하면 `saveFailed`만 해제됩니다. 화면에는 저장 완료가 표시되고 **다시 시도** 버튼이 사라지지만, 이후 새 편집은 송신되지 않아 저장 중에 머뭅니다. 세션 테스트 더블에서 이 순서를 재현했습니다.
- **근거** 수정 1 지시서 4항은 영역 복구 후 같은 탭에서 편집을 재개하도록 요구합니다. [T-P6-G7B-fix1.md](/D:/project/DBModeler/docs/impl/specs/T-P6-G7B-fix1.md:14)
- **고칠 방법** ACK로 미확인 편집이 모두 확인되면 영역 복구에서 생긴 송신 보류와 저장 실패 표시를 함께 해제하세요. 미확인 편집이 남아 있는 동안은 **다시 시도**까지 보류를 유지하고, 지연 ACK 뒤 두 번째 복구에서도 새 편집이 저장되는지 회귀 테스트를 추가하세요.

| 이전 지적 | 재리뷰 결과 |
|---|---|
| TP6G7B-RR1-01 | 해결. 기존 속성은 바뀐 칸만 검사하고, 새 속성·되살린 속성·새 엔터티는 두 칸을 모두 검사합니다. 도메인만 지우거나 바꾸는 경우는 허용하고, `type`을 다른 중지 타입으로 바꾸면 거절하는 통합 테스트가 추가됐습니다. |
| TP6G7B-RR1-03 | 해결. 쓰기 허용 알림이 반복되거나 자동 재연결돼도 보류 프레임은 **다시 시도** 전까지 송신되지 않습니다. 이번 수정이 만든 별도 회귀는 RR2-01입니다. |

변경된 단위 테스트 116개와 `git diff --check`가 통과했습니다. DB 통합 테스트와 E2E는 이번 재리뷰에서 재실행하지 않았습니다.

치명 0 · 높음 1 · 중간 0 · 낮음 0
- 조정자 판정: RR1-01 · RR1-03 해결. RR2-01(높음, 수정 2가 만든 회귀 — 지연 ACK 뒤 두 번째 영역 복구에서 새 편집이 송신되지 않음)은 속도 규칙 1의 막는 실패 → 수정 3(Codex gpt-6.3-astra high, 지시서 T-P6-G7B-fix3.md).

## 재리뷰 3(gpt-6.3-astra high, D-166, 2026-12-19) — 수정 3(Codex gpt-6.3-astra high) 커밋 e6c388ae · 4655516c

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**T-P6-G7B 재리뷰 3** — `274e84bc..4655516c`

| 이전 지적 | 재리뷰 결과 |
|---|---|
| TP6G7B-RR2-01 | **해결.** [session.ts:440](apps/web/src/pages/model/collab/session.ts#L440)에서 마지막 ACK로 미확인 편집이 0건이 되면 `restoreHold`와 `saveFailed`를 함께 해제합니다. 두 번째 영역 복구 뒤에도 새 편집의 송신과 저장을 확인했습니다. |
| TP6G7B-RR1-03 | **해결 유지.** 부분 ACK 후 쓰기 허용 알림이 반복되어도 미확인 편집이 남아 있으면 [다시 시도] 전까지 송신을 차단합니다. |

이번 수정으로 보류가 조기에 해제되는 회귀는 발견되지 않았습니다.

**검증 결과**
- 세션 단위 테스트 111개 통과, 실패 0개, 건너뜀 0개.
- 부분 ACK 이후 반복 알림과 추가 편집을 조합한 `off`·`deleted` 두 사례도 메모리에서 추가 검증해 모두 통과.
- `git diff --check` 통과.
- E2E와 typecheck는 이번 재리뷰에서 재실행하지 않았습니다. 파일 변경은 없습니다.

치명 0 · 높음 0 · 중간 0 · 낮음 0
- 조정자 판정: 통과 → 병합.
