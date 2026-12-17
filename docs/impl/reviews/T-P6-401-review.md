# T-P6-401 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 8b3c843c..f75229ef)

치명 0 · 높음 3 · 중간 4 · 낮음 0

T-P6-401 1차 리뷰는 수정이 필요합니다. `8b3c843c`에서 `f75229ef`까지의 diff를 읽기 전용으로 검토했습니다.

### 막는 지적

- **[TP6401-01] 높음 · `apps/web/src/pages/ops-status/OpsStatusPage.tsx:462`**  
  정상 응답을 받은 뒤 [새로 고침]이 500으로 실패하면, 캐시에 남은 `q.data`가 우선되어 초록 정상 배너가 그대로 표시됩니다. T-P6-401 작업 1의 읽기 실패 상태를 표시하도록 조회 오류를 기존 데이터보다 먼저 처리하고, 정상 응답 직후 재조회가 실패하는 경우를 검증하세요.

- **[TP6401-02] 높음 · `apps/web/src/pages/ops-status/OpsStatusPage.tsx:345`**  
  작업 대기열과 정기 작업을 한 카드에 표시하면서 머리는 `cards.queue`만 읽습니다. 대기열이 최신이고 `cards.jobs`가 오래됐거나 읽기 실패인 경우, 정기 작업 결과 옆에서 해당 신선도를 확인할 수 없습니다. T-P6-401 작업 1과 `BH-ops-status-022`에 따라 두 항목의 마지막 확인 시각과 신선도를 각각 표시하고, 두 값이 다른 응답을 검증하세요.

- **[TP6401-03] 높음 · `apps/web/src/pages/ops-status/OpsStatusPage.tsx:454`**  
  상태 조회가 진행 중인 동안 [확인]을 제출할 수 있습니다. 확인 POST가 먼저 성공하고 이전 rev를 담은 상태 GET이 나중에 완료되면, 성공 토스트 뒤에 `이름 · HH:MM 확인함`이 다시 [확인] 버튼으로 바뀝니다. `BH-ops-status-019`와 `ops.openapi.json`의 확인 성공 표시를 지키도록 진행 중인 조회를 취소하거나 응답을 rev 기준으로 조정하세요. 두 응답의 완료 순서를 제어하는 시험으로 확인할 수 있습니다.

### 후속 지적

- **[TP6401-04] 중간 · `apps/web/src/pages/ops-status/OpsStatusPage.tsx:431`**  
  직접 접근 가드는 `need=Admin&what=시스템 상태`를 넣고 `replace`합니다. 상태 API나 확인 API에서 403을 받는 경로는 `authRedirect`에 화면 정보를 넘기지 않아 일반 403으로 이동합니다. `ops.openapi.json`의 상태 조회 403 계약에 맞춰 화면 정보를 전달하고, 시험에서 `need`와 `what`까지 확인하세요.

- **[TP6401-05] 중간 · `apps/web/src/pages/audit/AuditPage.tsx:155`**  
  감사 내보내기 안내는 필터를 바꾸면 숨지만 상태에 남습니다. 이전 필터로 돌아가면 과거 `total`과 조각 수가 다시 표시되고, 같은 조건에서 일반 내보내기에 성공해도 안내가 남습니다. 조건 변경과 일반 내보내기 성공 시 안내를 초기화하세요. 422 응답에 대해 `auditExportParts(total)`로 버튼을 만들고 같은 필터에 `part=1…N`을 보내는 동작은 계약의 `auditExportPartRange`와 일치합니다.

- **[TP6401-06] 중간 · `e2e/behaviors/ops-status.spec.ts:27`**  
  `page.route` 응답에 OpenAPI가 정수로 선언한 바이트 필드의 소수값이 들어갑니다. 149행의 보조 알림 ID `b`도 `OpsAlert.id`의 UUID 형식에 어긋납니다. 바이트를 정수로 만들고 유효한 UUID를 사용해 대체 응답을 계약에 맞추세요.

- **[TP6401-07] 중간 · `e2e/behaviors/ops-status.spec.ts:145`, `apps/web/test/ops-status-page.test.ts:302`**  
  E2E는 `BH-ops-status-027`의 저장 공간 미측정 안내와 배지를 단언하지만 제목에 행 ID가 빠져 추적에서 누락됩니다. 409 단위 시험은 제목에 ‘이미 확인 · 해결됨’을 포함하지만 실제로는 `CONFLICT_STALE_REVISION`만 보내고 토스트에 글자가 있는지만 확인합니다. E2E 제목에 027을 추가하고, `CONFLICT_STATE`의 `acked`와 `resolved`에 대해 알림 문구와 재조회 후 행 상태를 각각 단언하세요.

`005`는 Q-4 목업 전용, `021`·`033`은 T-P6-201 서버 동작, `034`~`036`은 T-P6-701 점검 페이지 범위입니다. 실제 API를 기다리는 `fixme` 1건은 지시서에 근거가 있습니다. 현재 본문은 상태 조회 200·403까지만 검사하므로, 해제할 때 실제 알림 확인과 감사 기록 단언을 추가해야 합니다.

`git diff --check`는 통과했습니다. 단위 시험과 E2E 결과는 작업자 보고를 확인했으며 이번 리뷰에서 재실행하지 않았습니다.

### 조정자 판정(2026-12-18)
- 막는 실패: TP6401-01 · 02 · 03(높음 3) → 수정 1(T-P6-401-fix1.md, opus-5-5 medium).
- 후속: TP6401-04 → F-1820, 05 → F-1821, 06 → F-1822, 07 → F-1823.
- 실제 API를 기다리는 fixme 1건은 201 병합 뒤 해제 작업에서 실제 알림 확인 · 감사 기록 단언 추가(리뷰 지적 반영).

## 재리뷰 1 (gpt-6.2-sol · medium, f75229ef..89b7d784)

치명 0 · 높음 1 · 중간 0 · 낮음 0

**[TP6401-RR1-01] 높음 · [OpsStatusPage.tsx:446](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/ops-status/OpsStatusPage.tsx:446)**

- **문제** · TP6401-03이 남아 있습니다. `queryFn`이 rev를 비교한 뒤 TanStack Query가 결과를 캐시에 저장하기 전에 확인 POST가 성공하면, GET 결과가 확인 상태를 덮어씁니다. 설치된 TanStack Query로 `GET이 rev 3과 비교 → POST가 rev 4 저장 → 최종 캐시가 rev 3으로 복귀`를 재현했습니다. 이 순서에서는 `BH-ops-status-019`가 요구하는 ‘확인함’ 표시 유지가 깨집니다.
- **고칠 방향** · GET 결과를 캐시에 반영하는 시점에 현재 알림과 rev를 비교하고, POST가 비교와 저장 사이에 완료되는 순서를 회귀 테스트에 추가하세요.

**이전 지적 확인**

- **TP6401-01 해결** · 재조회 실패 시 읽기 실패 배너가 표시되고 캐시에 남은 카드가 숨겨집니다.
- **TP6401-02 해결** · `#os-jobs-h`가 `cards.jobs`의 마지막 확인 시각과 신선도를 대기열과 별도로 표시합니다. 목업 대비 정기 작업 표 위에 한 줄이 추가됐으며, `BH-ops-status-022`의 항목별 표시 요구를 충족합니다.
- **TP6401-03 미해결** · 병합 자체는 동일 ID의 rev를 비교합니다. 새 알림은 포함하고, 해결되어 응답에서 빠진 알림은 제거하며, rev가 같으면 서버 응답을 따릅니다. 다른 사용자 쿼리 키의 캐시는 영향을 받지 않았습니다.

`git diff --check`와 읽기 전용 재현을 수행했습니다. Vitest와 Playwright는 재실행하지 않았습니다.

### 조정자 판정(2026-12-18)
- TP6401-01 · 02 해결. TP6401-03 미해결(RR1-01 높음 — 비교와 캐시 저장 사이 POST 완료) → 수정 2(T-P6-401-fix2.md, opus-5-5 medium). 목업에 없는 정기 작업 줄 1개 → F-1835(UX 확인).

## 재리뷰 2 (gpt-6.2-sol · medium, 89b7d784..b80bdb43)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**TP6401-RR1-01 해결.** `89b7d784` → `b80bdb43` 변경분을 검토했습니다. `structuralSharing`이 GET 결과를 저장하는 순간의 캐시와 rev를 비교하므로, 먼저 저장된 POST의 rev 4와 ‘확인함’ 표시가 유지됩니다. 첫 로드에서는 응답을 그대로 사용하고, 조회 오류는 기존 오류 경로로 처리합니다. 새 알림은 추가되고 응답에서 사라진 알림은 제거됩니다. [OpsStatusPage.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/ops-status/OpsStatusPage.tsx:449)

추가된 회귀 테스트와 같은 순서로 GET과 POST 응답을 풀어 실제 API 클라이언트와 TanStack Query에서 확인했습니다. 수정 전에는 GET이 rev 3을 읽은 뒤 POST가 rev 4를 저장하고, 이어 GET이 rev 3으로 덮었습니다. 수정 후에는 마지막 GET 저장에서도 rev 4가 유지됐습니다. [회귀 테스트](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/test/ops-status-page.test.ts:351)

`git diff --check`를 통과했습니다. Vitest와 Playwright는 이번 리뷰에서 재실행하지 않았습니다. 작업자 보고는 Vitest 31건 통과, Playwright 7건 통과·1건 건너뜀입니다.

### 조정자 판정(2026-12-18)
- 통과 → 병합 · G4. 201 대기 fixme 1건은 201 병합 뒤 해제 작업(실제 알림 확인 · 감사 단언 추가).
