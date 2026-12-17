# T-P6-102 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 225e38e7..d7cc82d3)

치명 0 · 높음 4 · 중간 1 · 낮음 0

### T-P6-102 리뷰 1 · 병합 보류

[TP6102-01] **높음 · `0048_p6_102_ops.sql:105` · 앱 DB 역할에 운영 기록 전체 쓰기 권한을 부여합니다.**  
`neodb_app`에 5개 표의 `INSERT`, `UPDATE`, `DELETE`를 모두 부여합니다. 운영 설계 §8.7은 앱 역할을 읽기와 알림 ACK 열 갱신으로 제한하고, 호스트 기록과 알림 전이·보존을 별도 역할에 맡깁니다. 역할별 권한을 분리하고, API가 `checks.stale` 알림을 열 때도 그 작업에 필요한 권한만 부여하도록 201 계약과 함께 정리해야 합니다. 통합 시험에는 앱 역할의 일반 쓰기 거부를 추가해야 합니다. [0048 마이그레이션](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/migrations/0048_p6_102_ops.sql:100), [운영 설계 §8.7](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/arch/04-ops-self-check-plan.md:225)

[TP6102-02] **높음 · `ops.ts:74` · 오래되거나 읽기에 실패한 값이 요약에서 정상으로 표시됩니다.**  
`opsTiles`에 `diskFresh: 'stale'`, `queueFresh: 'error'`와 마지막 정상값을 함께 주면 두 칸이 모두 `ok`를 반환합니다. 응답의 `at`도 가장 최근 점검 하나의 시각이어서, 401이 카드마다 실제 측정 시각을 표시할 수 없습니다. 운영 설계 §8.6과 BH-ops-status-022·027·029에 맞춰 해당 카드나 항목의 측정 시각과 신선도를 계약에 담고, 요약 판정에 반영해야 합니다. 배너도 `none`과 `error`를 `stale`과 구분해야 합니다. [요약 판정](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ops.ts:74), [상태 응답](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/api-client/contract/fragments/ops.openapi.json:183), [운영 설계 §8.6](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/arch/04-ops-self-check-plan.md:207)

[TP6102-03] **높음 · `ops.ts:64` · 재시도 중인 정기 작업도 새 알림을 엽니다.**  
201에 넘긴 규칙을 그대로 연결하면 최근 실행이 `retry`이고 마지막 성공이 충분히 최근이어도 `warn`이 곧바로 `open` 이벤트를 만듭니다. 이 조합은 순수 함수 실행으로 확인했습니다. 운영 설계 §8.10 T-09는 재시도 소진과 예약 누락에만 알림을 요구합니다. 화면 표시 수준과 알림 전이 입력을 구분하고, 재시도 성공·강제 종료·소진·누락 각각의 알림 여부를 단언해야 합니다. [정기 작업 판정](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ops.ts:59), [알림 전이](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ops.ts:114), [운영 설계 T-09](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/arch/04-ops-self-check-plan.md:270)

[TP6102-04] **높음 · `ops.openapi.json:109` · WAL 보관 장애 때 복구점 표시를 막는 조건이 빠졌습니다.**  
현재 계약은 성공한 복구 시험에서 얻은 `recoverPoint`를 `walLevel: 'fail'`과 함께 반환할 수 있습니다. 401이 시각을 그대로 그리면 WAL 보관 중단 뒤에도 복구점이 시각으로 표시됩니다. 운영 설계 §8.10 T-06은 이 경우 화면에 ‘확인 안 됨’을 요구합니다. WAL 장애 시 반환할 `recoverPoint`를 명시하고, 과거 복구 시험이 성공한 상태에서 WAL 보관이 끊기는 사례를 계약 시험에 추가해야 합니다. [백업 응답 계약](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/api-client/contract/fragments/ops.openapi.json:106), [운영 설계 T-06](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/arch/04-ops-self-check-plan.md:267)

[TP6102-05] **중간 · `ops.ts:258` · nginx 503 응답의 코드와 재시도 필드 위치가 설계와 다릅니다.**  
§8.3은 `SERVICE_UNAVAILABLE`과 최상위 `retryAfter`를 명시합니다. 새 계약은 기존 앱 오류 형식인 `SERVER_UNAVAILABLE`과 `detail.retryAfter`를 명시합니다. 701의 nginx 응답과 401의 재연결 처리가 같은 형식을 쓰도록 어느 형식이 기준인지 확정하고, 코드와 필드 위치를 함께 검증해야 합니다. [점검 페이지 계약](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/domain/src/ops.ts:258), [운영 설계 §8.3](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/arch/04-ops-self-check-plan.md:188)

**나머지 확인 결과.** `settings` 재사용은 Admin에게만 메뉴를 표시하고, 다른 역할은 직접 접근 시 403으로 보내는 목업 및 RBAC 기준과 맞습니다. R-20은 업무 영역 관리 권한입니다. 감사 조각 F-1412·F-1698은 생성 OpenAPI의 두 operation과 필수 `sec` 필드를 대조했고, F-1013의 기존 역할 제한과 F-1676·F-1697·F-1713 반영, F-1421의 계약 자리도 확인했습니다. SC-OPS operation은 201 등록 전 단계의 계약 조각에 있습니다. 0048 스냅샷과 저널은 0047에 이어 새 스키마와 5개 표만 추가합니다. `db-roles`는 검사 대상을 늘렸고, `p6-101`은 마이그레이션 총수 고정 대신 48번째가 0047인지 확인하면서 기존 행 검증을 유지합니다.

**검증 범위.** `git diff --check`, 계약과 생성물의 읽기 전용 대조, 순수 함수 실행을 완료했습니다. 생성 재실행, DB 되돌림, `db-roles`와 `p6-101` 통합 시험은 이번 리뷰에서 실행하지 않았습니다. 작업자 보고에도 두 통합 시험은 미실행으로 기록되어 있습니다.

- 조정자 판정: 막는 실패 높음 4(TP6102-01 앱 역할 쓰기 권한 과다 · 02 신선도 · 측정 시각 누락으로 요약 ok · 03 재시도 중 알림 열림 · 04 WAL 장애 시 복구점) → 수정 1(opus-5-5 medium). TP6102-05(점검 503 코드 · retryAfter 위치 — 설계 §8.3과 앱 오류 형식 중 기준 확정) → F-1819.

## 재리뷰 1 (gpt-6.2-sol · medium, d7cc82d3..8ce73b9b)

치명 0 · 높음 2 · 중간 0 · 낮음 0

**[TP6102-RR1-01] 높음 · TP6102-01 미해결** · [0048_p6_102_ops.sql:108](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/migrations/0048_p6_102_ops.sql:108)

이전 커밋 `d7cc82d3`의 0048을 적용한 DB에서는 Drizzle이 같은 마이그레이션을 다시 실행하지 않습니다. `db:roles`를 다시 실행해도 두 운영 역할의 권한만 갱신되므로, `neodb_app`에는 기존 ops INSERT·UPDATE·DELETE 권한이 남고 `ops.open_checks_stale`은 생성되지 않습니다. 수정 지시의 앱 권한 축소 조건과 운영 설계 §8.7을 충족하려면 후속 마이그레이션에서 앱 권한을 회수하고 ACK 열 권한과 함수 실행 권한을 부여해야 합니다. [10-roles.sql:148](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/infra/postgres/initdb/10-roles.sql:148)

**[TP6102-RR1-02] 높음 · TP6102-03 미해결** · [ops.ts:81](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ops.ts:81)

`opsJobAlertInput`은 `killed`일 때 마지막 성공이 없거나 주기의 두 배보다 오래되면 `fail`을 반환합니다. 두 경우 모두 함수 실행으로 확인했습니다. 운영 설계 §8.10 T-09는 재시도 소진과 예약 누락에만 알림을 요구합니다. 재시도 예정인 `killed`를 `retry`와 같이 처리하고, 성공 이력이 없는 경우와 오래된 경우를 회귀 시험에 추가해야 합니다. [운영 설계 T-09](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/arch/04-ops-self-check-plan.md:270)

TP6102-02는 카드별 `at`·`fresh`가 계약에 포함되고 요약 칸과 배너에 반영되는 것을 확인했습니다. TP6102-04는 WAL 장애 시 계약이 복구 시각을 거절하고 규칙이 `recoverPoint: null`, `recoverWhy: 'wal-fail'`을 반환하는 것을 확인했습니다.

`git diff --check`는 통과했습니다. PostgreSQL 통합 시험은 재실행하지 않았습니다.

- 조정자 판정: 02 · 04 해결. **RR1-01 기각**(막는 실패 아님) — d7cc82d3의 옛 0048은 main에 병합된 적이 없고 이 worktree DB(t-p3-107)에만 적용됐다. 첫 출시 전이라 설치된 곳도 없다(F-807 기각과 같은 근거). 수정 2에서 worktree DB를 -Reset해 최종 0048을 처음부터 적용하고 통합으로 확인한다. **RR1-02 채택**(TP6102-03 미해결 — 재시도 예정 killed가 fail) → 수정 2(opus-5-5 medium).

## 재리뷰 2 (gpt-6.2-sol · medium, 8ce73b9b..f16a0210)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**TP6102-RR1-02 해결.** `8ce73b9b..f16a0210` 변경분을 검토했습니다. 재시도 예정인 `killed`는 성공 이력이 없거나 오래돼도 `ok`를 반환하며 알림을 열지 않습니다. `killed`는 `retryExhausted: true`일 때만 `fail`을 반환하고, 예약 누락(`missed`)은 `fail`을 반환합니다. [알림 판정 코드](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ops.ts:80) · [운영 설계 §8.10 T-09](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/arch/04-ops-self-check-plan.md:270)

201 워커는 `ops.job_runs.attempt`와 큐의 최대 시도 횟수로 `retryExhausted`를 계산해 전달할 수 있습니다. 검증 범위는 입력 계약과 규칙 단위 테스트까지입니다. [시도 횟수 스키마](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/migrations/0048_p6_102_ops.sql:67)

`ops.test.ts` 28개 통과, `git diff --check` 통과. 파일 변경은 없었습니다.

- 조정자 판정: 통과 → 병합. infra/postgres/initdb/10-roles.sql 수정은 조정자 허용(역할 생성 위치가 infra — NOLOGIN 역할 멱등 생성 · ops 권한 재부여). 201 할 일: retryExhausted 계산 · cards · opsRecoverPoint · ops.open_checks_stale, infra 할 일: 두 운영 역할 LOGIN · 비밀번호 · compose 연결.
