# T-P6-101 리뷰

## 리뷰 1(gpt-6.2-sol medium, main...3601da41) — 치명 1 · 높음 6 → 수정 1

치명 1 · 높음 6 · 중간 1 · 낮음 1

**[TP6101-01] 치명 · `packages/db/migrations/0047_p6_101_area_life.sql:13`**  
문제 — F-385로 가져오기 묶음이 시스템 영구 삭제 후에도 남지만, 현재 코드 예약 해제는 그 묶음을 검사하지 않습니다. 같은 코드가 새 시스템에 배정되면 `batchForView`는 과거 묶음의 `systemCode`를 새 시스템의 조회 범위로 판정하므로, 새 시스템에만 권한이 있는 계정이 이전 시스템의 가져오기 자료를 볼 수 있습니다.  
근거 — 설계 §13.1·§13.2, `apps/api/src/catalog/system-life.service.ts:292`, `apps/api/src/model-imports/access.ts:69`. 작업자 보고에는 예약 해제 검사를 T-P6-202로 넘긴다고 적혀 있습니다.  
고칠 방향 — 0047이 적용되는 시점부터 보존 묶음이 있는 코드의 예약 해제를 차단하거나, 묶음의 조회 범위를 재사용 가능한 시스템 코드와 분리합니다. 시스템 영구 삭제와 묶음 보존은 계속 허용하고, 코드 재사용으로 과거 묶음이 노출되지 않는지 검증합니다.

**[TP6101-02] 높음 · `packages/db/migrations/0047_p6_101_area_life.sql:24`**  
문제 — 기존 새 영역 가져오기 취소는 `deleted_at`, `deleted_by`, `purge_at`을 쓰고 `off`를 기본값 `false`로 둡니다. 0047 이후에는 새 제약이 이 갱신을 거절해 영역째 취소가 실패합니다. 새 통합 시험은 `off`와 `off_at`을 직접 채우므로 이 회귀를 잡지 못합니다.  
근거 — `model-imports.openapi.json:2303`의 `areaDeleted: true` 계약, `apps/api/src/model-imports/model-imports.service.ts:650`, `apps/api/test/integration/model-imports.test.ts:197`.  
고칠 방향 — 기존 쓰기 경로가 새 제약과 호환되도록 0047에서 처리하거나, 기존 경로의 갱신과 제약 적용을 같은 배포로 묶습니다.

**[TP6101-03] 높음 · `packages/db/migrations/0047_p6_101_area_life.sql:27`**  
문제 — 새 `reject_ck`는 모든 요청 종류의 거절에 `NULL`을 허용합니다. 추가로 0036이 허용했던 공백만 들어 있는 거절 사유나, 거절 외 상태의 빈 문자열이 기존 행에 있으면 0047 적용 자체가 실패합니다. 새 통합 시험도 `role_change` 대신 `role_grant`의 `NULL` 거절을 성공으로 고정합니다.  
근거 — `docs/impl/specs/T-P5-002.md:20`, F-1599, `packages/db/migrations/0036_p4_101_org.sql:25`, `packages/db/test/integration/p6-101-area-life.integration.ts:97`.  
고칠 방향 — 사유 선택은 `role_change`의 거절에만 적용합니다. 기존 제약이 허용한 값의 처리 방침을 마련하고, 0046에서 해당 행을 넣은 뒤 올리는 시험과 종류별 거절 시험을 추가합니다.

**[TP6101-04] 높음 · `packages/api-client/contract/fragments/area-life.openapi.json:281`**  
문제 — 정리 요청의 `x-perm`과 `areaRequestGate`는 `model.edit`만 요구합니다. 이 권한은 `biz`에도 있으므로 계약대로 구현하면 담당 시스템의 업무 담당자도 요청을 보내고 Admin 알림을 발생시킬 수 있습니다. 목업은 Admin이 아닌 모델러에게 이 동작을 제공합니다.  
근거 — W-7, BH-system-068, `docs/ux/mockups/system.html:174`, `packages/rules/src/perms.ts:37`, `packages/rules/src/area-life.ts:117`.  
고칠 방향 — PERMS는 유지하고, 요청 전용 판정에서 현재 모델러 역할과 담당 범위를 함께 검사합니다. `biz` 단독 및 `admin`·`modeler` 겸임의 거절을 시험합니다.

**[TP6101-05] 높음 · `packages/api-client/contract/fragments/area-life.openapi.json:54`**  
문제 — 정리 미리보기는 `deny`에 실행용 `areaLifeGate(kind)` 결과를 넣도록 합니다. GET에는 사유 입력이 없어서 이력 있는 정상 영역도 `why_required`가 됩니다. 목업은 이 경우 사유 입력란을 열고 제출 시 검사합니다. 복제 미리보기에도 같은 문제가 있습니다. GET은 복제 이름을 받지 않는데 실행용 판정은 `cloneName`이 없으면 `name_required`를 반환합니다.  
근거 — `docs/ux/mockups/system.html:209`, `docs/ux/mockups/system.html:226`, `docs/ux/mockups/system.html:263`, `packages/rules/src/area-life.ts:76`, `packages/rules/src/area-life.ts:105`, `area-life.openapi.json:168`.  
고칠 방향 — 미리보기는 권한·상태·대상 조건을 판정하고, 사유와 복제 이름은 실행 시 검증하도록 계약을 명시합니다. 이력 있는 영역의 두 미리보기를 실제 규칙 출력으로 시험합니다.

**[TP6101-06] 높음 · `packages/api-client/contract/fragments/area-life.openapi.json:168`**  
문제 — 계약은 변환 불가 타입이 있으면 [옮기기]를 비활성화하도록 합니다. 목업은 그 타입을 그대로 남긴다는 경고와 매핑 링크를 보여 주고 이동을 허용합니다. 현재 계약대로 구현하면 Admin이 DBMS가 다른 시스템으로 영역을 옮기는 경로가 막힙니다.  
근거 — BH-system-037, `docs/ux/mockups/system.html:214`, `docs/ux/mockups/system.html:221`.  
고칠 방향 — `typeBlocked`를 경고용 데이터로 정의하고, 변환 불가 타입을 유지한 채 이동할 수 있음을 계약과 시험에 반영합니다.

**[TP6101-07] 높음 · `packages/api-client/contract/fragments/area-life.openapi.json:187`**  
문제 — 단건 이동 계약은 컬럼 변환과 끊기는 참조를 설명하지만, 기존 업무 담당자 영역 할당 정리와 그 감사 기록, 대상에 있는 복제본으로 참조를 다시 잇는 동작이 빠져 있습니다. 미리보기도 끊기는 참조를 한 방향으로만 정의해 목업에서 따로 보여 주는 양방향 영향 목록을 구성하기 어렵습니다.  
근거 — FB-7·F7-04, `docs/ux/mockups/assets/app.js:619`, `docs/ux/mockups/system.html:211`, `packages/domain/src/area-life.ts:238`.  
고칠 방향 — 이동 계약에 할당 해제와 감사, 대상 복제본으로의 참조 재연결을 명시하고, 미리보기에서 들어오는 참조와 나가는 참조를 구분할 수 있게 합니다.

**[TP6101-08] 중간 · `packages/api-client/contract/fragments/area-life.openapi.json:305`**  
문제 — `If-Match`가 필수이고 오래된 rev는 `409 CONFLICT_STALE_REVISION`으로 합의돼 있습니다. 누락·형식 오류는 공통 정의에 없으며, `restore`·`revive`·`purge`·`move`의 `x-errors` 일부에는 기존 rev 파서가 반환하는 `400 VALIDATION_REQUIRED_INPUT` 또는 `400 VALIDATION_FORMAT`이 빠져 있습니다. 현재 계약 시험은 헤더 참조와 409만 확인합니다.  
근거 — 설계 §6, `apps/api/src/catalog/catalog-input.ts:188`, `packages/api-client/test/p6-101-area-life-contract.test.ts:108`.  
고칠 방향 — 기존 파서와 같은 누락·형식·오래된 rev 응답을 공통 계약에 적고, 헤더를 받는 모든 operation에서 확인합니다.

**[TP6101-09] 낮음 · `packages/db/test/integration/p6-101-area-life.integration.ts:108`**  
문제 — F-1608 시험은 `before_move` 삽입 성공과 알 수 없는 종류 거절을 표방하지만, 실제 단언은 제약 정의의 문자열 검색입니다. 복제 원본 FK 시험에 붙인 `BH-system-039`도 해당 ID가 요구하는 결재 중 이동 차단을 검증하지 않습니다.  
근거 — 시험 계획 §1 T4, `docs/impl/trace/behaviors/system.json:546`.  
고칠 방향 — F-1608은 실제 삽입 성공과 `23514`를 단언하고, FK 시험의 추적 태그를 검증하는 동작에 맞춥니다.

`main...3601da41`을 읽기 전용으로 검토했습니다. KST 기준 예정일 당일은 보관에 포함되고 다음 날 00:00부터 만료되는 동작이 목업의 날짜 비교와 일치합니다. `before_move`는 DB와 전체 종류 목록에 추가됐고 기존 collab 이동은 `before_bulk`를 계속 써서 현 경로의 런타임 충돌은 확인되지 않았습니다. 0047 스냅샷 차이와 `git diff --check`를 확인했으며, API 클라이언트 생성물과 OpenAPI 묶음은 변경 목록에 없었습니다. 전체 통합 시험과 마이그레이션 롤백은 실행하지 않았습니다.
- 조정자 판정: 01 ~ 07 → 수정 1. 08 중간 · 09 낮음 → F-1757 · F-1758.

## 재리뷰 1 (gpt-6.2-sol · medium, 3601da41...3a1effad) — 막는 지적 남음

치명 1 · 높음 1 · 중간 1 · 낮음 0

**[TP6101-RR1-01] 치명 · [0047_p6_101_area_life.sql:55](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/migrations/0047_p6_101_area_life.sql:55)**

- 문제 — TP6101-01 미해결. 같은 코드로 순차 등록하거나 코드를 바꾸면 트리거가 거절하고, 소문자와 공백이 들어간 코드는 `systems_code_ck`가 거절합니다. 동시 쓰기에서는 묶음 존재 검사와 코드 확정이 직렬화되지 않습니다. 검사 시점에 다른 트랜잭션의 묶음이 아직 보이지 않으면 코드가 재사용될 수 있습니다. 가져오기 조회 권한은 `systemCode`로 판정하므로, 이 경우 새 시스템 담당 범위에 옛 묶음이 노출될 수 있습니다.
- 근거 — T-P6-101 수정 1의 TP6101-01, 백엔드 설계 §13.1·§13.2, [access.ts:77](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/model-imports/access.ts:77).
- 고칠 방향 — 묶음 쓰기와 시스템 코드 등록·변경·영구 삭제가 같은 코드의 잠금을 공유하도록 하고, 최종 검사에서 커밋된 상태를 확인합니다. 두 트랜잭션이 겹쳐도 옛 묶음과 새 시스템이 같은 코드를 공유할 수 없는지 DB 시험으로 확인합니다.

**[TP6101-RR1-02] 높음 · [area-life.openapi.json:168](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/api-client/contract/fragments/area-life.openapi.json:168)**

- 문제 — TP6101-05 수정에서 추가한 회귀입니다. 복제 미리보기는 원본 이름이 대상에 이미 있으면 `deny: name_taken_clone`을 반환하도록 명시합니다. GET에는 사용자가 편집한 복제 이름을 전달할 수 없으므로, 계약에 따라 `deny`를 적용하면 사용자가 다른 이름을 입력해도 미리보기 차단을 해제할 수 없습니다.
- 근거 — 목업은 이름 충돌로 미리보기 버튼을 막는 조건을 이동에만 적용하며, 복제는 제출 시 입력한 이름을 검사합니다. [system.html:210](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/ux/mockups/system.html:210), [system.html:254](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/ux/mockups/system.html:254).
- 고칠 방향 — 복제 이름 충돌은 제출한 이름으로 실행 단계에서 판정합니다. 기본 이름의 충돌을 미리 알릴 경우 사용자가 이름을 바꿔 제출할 수 있게 표시합니다.

**[TP6101-RR1-03] 중간 · 후속 · [0047_p6_101_area_life.sql:35](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/migrations/0047_p6_101_area_life.sql:35)**

- 문제 — 인자 하나를 받는 `btrim`은 일반 스페이스만 제거합니다. 탭이나 줄바꿈만 있는 옛 사유는 정리되지 않고, 같은 값이 새 거절 사유로 들어와도 제약을 통과합니다.
- 고칠 방향 — 마이그레이션과 스키마 제약에 동일한 공백 판정을 적용합니다. 내용이 있는 기존 사유의 보존과 탭·줄바꿈만 있는 값의 정리를 함께 검증합니다.

TP6101-02의 기존 가져오기 취소 쓰기, TP6101-04의 모델러·Admin 판정과 PERMS 유지, TP6101-06·07의 타입 경고와 이동 계약은 정적 검토에서 추가 지적이 없었습니다. TP6101-03의 `role_change` 한정 NULL 허용과 일반 스페이스 정리도 확인했습니다.

`3601da41...3a1effad`에서 관련 단위 시험 40개가 통과했고 `git diff --check`도 통과했습니다. DB 통합 시험은 실행하지 않았으며 동시성 지적은 정적 검토 결과입니다. 파일은 수정하지 않았습니다.
- 조정자 판정: RR1-01(치명, 01 미해결 — 동시 쓰기 직렬화) · RR1-02(높음, 이번 수정이 만든 회귀) → **수정 2**(opus-5-5 medium). RR1-03 중간 → F-1766(103).

## 재리뷰 2 (gpt-6.2-sol · medium, 3a1effad...861c5892) — 막는 지적 남음

치명 1 · 높음 0 · 중간 2 · 낮음 0

**[TP6101-RR2-01] 치명 · [0047_p6_101_area_life.sql:44](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/migrations/0047_p6_101_area_life.sql:44)**

- 문제 — **RR1-01 미해결.** `SERIALIZABLE` 쓰기는 코드 잠금을 얻은 뒤에도 이전 스냅숏을 사용합니다. 상대 쓰기가 앱의 기본 격리 수준인 `READ COMMITTED`이면 PostgreSQL의 직렬화 검사도 두 트랜잭션의 일관성을 보장하지 않습니다. 묶음 검사에서 이미 커밋된 과거 묶음을 놓치면 같은 코드가 새 시스템에 배정되어, 코드 기반 조회에서 과거 묶음이 새 시스템 범위에 노출될 수 있습니다. [수정 2 지시서](/D:/project/DBModeler/docs/impl/specs/T-P6-101-fix2.md) · [PostgreSQL 18 일관성 검사 §13.4](https://www.postgresql.org/docs/18/applevel-consistency.html)
- 고칠 방향 — 현재 잠금 방식에서는 관련 쓰기를 `READ COMMITTED`로 제한하고, `REPEATABLE READ`와 `SERIALIZABLE` 쓰기가 모두 거절되는지 검증합니다.

**[TP6101-RR2-02] 중간 · 후속 · [0047_p6_101_area_life.sql:48](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/migrations/0047_p6_101_area_life.sql:48)**

- 문제 — 코드 정렬은 트리거 호출 한 번에만 적용됩니다. 여러 행이나 문장을 처리하면 앞서 잡은 코드 잠금이 트랜잭션 끝까지 남고, 기존 `systems_name_code`의 전역 잠금과 획득 순서가 뒤집혀 교착이 생길 수 있습니다. [기존 전역 잠금](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/migrations/0004_catalog_types_model.sql:139)
- 고칠 방향 — 여러 코드를 쓰는 경로에서 기존 전역 잠금과 코드별 잠금의 획득 순서를 통일합니다.

**[TP6101-RR2-03] 중간 · 후속 · [p6-101-area-life.integration.ts:165](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/test/integration/p6-101-area-life.integration.ts:165)**

- 문제 — 네 경우 모두 두 연결을 사용하지만, 후발 문장이 잠금 대기에 들어갔는지는 확인하지 않습니다. 300ms 안에 후발 문장이 서버에 도달하지 않으면 순차 실행에서도 기대한 오류와 최종 상태가 나올 수 있습니다.
- 고칠 방향 — 후발 연결이 선행 연결의 잠금 해제를 기다리는 상태를 관찰한 뒤 선행 트랜잭션을 커밋합니다.

**RR1-02 해결.** 복제 미리보기는 이름 충돌로 차단하지 않고, 복제 실행 계약은 제출한 이름으로 충돌을 판정합니다. 이동 미리보기의 이름 충돌 차단은 유지되며 목업 동작과 일치합니다. [이동 미리보기](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/ux/mockups/system.html:210) · [복제 제출](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/ux/mockups/system.html:254)

`3a1effad...861c5892`에서 묶음 쓰기와 시스템 등록·코드 변경·영구 삭제가 같은 잠금 함수를 호출하는 것을 확인했습니다. 함수는 호출자 권한으로 실행되며 `neodb_app`에 `EXECUTE`가 부여됩니다. 변경된 단위 시험 3개 파일에서 40건이 통과했고 `git diff --check`도 통과했습니다. DB 통합 시험 네 경우는 정적으로 검토했으며 실행하지 않았습니다.
- 조정자 판정: RR2-01 치명(RR1-01 미완) → **수정 3**(Codex gpt-6.3-astra high, D-153) · 수정 3 뒤 원인 점검. RR2-02 · 03 중간 → F-1777 · F-1778. RR1-02 해결.

## 수정 3 뒤 원인 점검(조정자, 회차 규칙 — 2026-12-17 16:00)
- 사양 · 크기 · 의견 충돌 아님. 원인은 **DB 동시성 설계의 단계적 보강**: 리뷰 1(재사용 검사 없음) → 수정 1(순차 검사) → 수정 2(코드별 잠금) → 재리뷰 2(높은 격리 스냅숏 틈). 수정 3(Codex Astra high, 536e65c1 · 18a6de35)은 intake.system_code_lock에서 READ COMMITTED 외 격리를 55000으로 거절, 다섯 쓰기 × 세 격리 시험 + 실제 잠금 대기 관찰(F-1778 함께 처리). 앱에서 높은 격리로 여는 경로 없음(작업자 조사). 계속 진행(재리뷰 3 Astra, D-166).
- typecheck 1 실패는 worktree가 main의 @neodb/domain dist를 가리키는 환경 문제(작업 브랜치 선언으로 9개 패키지 · 앱 0 오류) — 병합 뒤 main G4(build · typecheck)로 확인.

## 재리뷰 3 (gpt-6.3-astra · high, 861c5892...18a6de35) — 통과

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**[TP6101-RR2-01] 해결** — `0047_p6_101_area_life.sql:44~85`

- 다섯 쓰기 모두 공통 잠금 함수를 거치며, `READ COMMITTED` 외 세 격리 수준을 `55000`으로 거절합니다. `READ UNCOMMITTED`도 명시적으로 거절해 수정 지시서와 일치합니다.
- 잠금 획득과 후속 검사가 별도 문장이며, 기본 `VOLATILE` 함수에서 새 스냅숏으로 검사합니다. [PostgreSQL 18 §36.7](https://www.postgresql.org/docs/18/xfunc-volatility.html)
- 시스템 등록·영구 삭제·묶음 등록 경로에서 높은 격리 수준을 지정하는 쓰기는 발견되지 않았습니다.

**[TP6101-RR2-03 / F-1778] 해결** — `p6-101-area-life.integration.ts:152~224`

- 다섯 쓰기 × 세 격리 수준 15건이 오류 코드와 메시지를 검증합니다.
- 겹침 네 경우 모두 `pg_locks`와 `pg_blocking_pids()`로 후발 연결이 선행 연결의 권고 잠금을 기다리는지 확인한 뒤 커밋합니다.

**검증 및 환경**

- `861c5892...18a6de35` 변경 파일 2개 정적 검토 및 `git diff --check` 통과.
- 변경된 통합 시험은 Docker 접근 거부로 초기화 실패했습니다. 통과 0건, 실패 0건, 건너뜀 25건, 종료 코드 1입니다. 작업자 보고의 25건 통과는 독립적으로 재확인하지 못했습니다.
- 기존 후속 F-1777은 이번 수정 범위에서 제외했습니다. 파일 변경은 없습니다.
- 조정자 판정: 통과 → 병합(리뷰어 환경에서 통합 시험은 Docker 거부로 건너뜀 — 병합 전 조정자가 실행).
