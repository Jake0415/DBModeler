# T-P6-801 리뷰

## 리뷰 1 — gpt-6.2-sol · medium · 73392e8d(범위 d354950b..73392e8d) · 2026-12-18

치명 0 · 높음 2 · 중간 4 · 낮음 0

- **[TP6801-01] 높음 · [s30-ops-status.spec.ts:55](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/e2e/scenarios/s30-ops-status.spec.ts:55)**  
  요약 칸은 개수와 라벨만 확인합니다. 서비스 상세 행의 상태, DB 연결·크기, 요약 칸의 값·설명이 비어 있어도 통과할 수 있습니다. `T-P6-801` ①, `BH-ops-status-010~014`, 목업 `ops-status.html` 168~187행에 맞춰 다섯 칸의 값·상태·설명과 서비스별 상태, DB 표시, 마지막 확인 시각을 단언하세요.

- **[TP6801-02] 높음 · [s30-ops-status.spec.ts:188](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/e2e/scenarios/s30-ops-status.spec.ts:188)**  
  새로 고침은 GET 횟수 증가와 토스트를 확인한 뒤 별도로 API를 조회합니다. 클릭으로 받은 응답이 성공했는지, 점검 작업을 다시 실행했는지는 확인하지 않습니다. `BH-ops-status-004`에 맞춰 클릭으로 발생한 응답의 200과 화면 반영을 확인하고, 클릭 전후의 마지막 점검 시각이 유지되는지 단언하세요.

- **[TP6801-03] 중간 · [s31-area-cleanup.spec.ts:290](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/e2e/scenarios/s31-area-cleanup.spec.ts:290)**  
  두 번째 API의 종료가 보장되지 않습니다. 빈 포트를 반환한 뒤 다시 바인딩하기까지 경합이 가능하고, `/healthz` 응답만으로는 생성한 프로세스가 해당 포트를 열었는지 알 수 없습니다. 시작 제한 시간에는 `kill()` 뒤 종료를 기다리지 않으며, 정리도 10초 뒤 종료 확인 없이 성공 처리합니다. 생성 즉시 프로세스를 추적하고, 시작 성공을 해당 프로세스에 연결하세요. 시작 실패와 타임아웃을 포함해 `exit`를 확인하고, 시나리오 DB 복원 전에 `beforeRestore`에서 종료 여부를 검증하세요.

- **[TP6801-04] 중간 · [s31-area-cleanup.spec.ts:236](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/e2e/scenarios/s31-area-cleanup.spec.ts:236)**  
  거절 뒤 알림 조회가 오류 JSON을 반환하거나 잘못 생성된 알림에서 요청 사유만 빠져도 ‘Admin 알림 없음’ 단언이 통과합니다. 알림 조회의 200을 확인하고, 거절 전후 대상 영역의 삭제 요청 알림을 비교하세요.

- **[TP6801-05] 중간 · [s31-area-cleanup.spec.ts:384](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/e2e/scenarios/s31-area-cleanup.spec.ts:384)**  
  ⑧은 감사 행 전체에서 `시스템`을 찾고, 모델 화면에서는 안내와 비활성 요소 하나를 찾습니다. 다른 열의 문자열이나 다른 영역의 도구로도 통과할 수 있습니다. `BH-system-071`과 `BH-model-527`에 맞춰 감사의 ‘한 사람’ 셀을 정확히 비교하고, 요청한 영역 ID와 화면에 열린 영역이 일치하는지 확인한 뒤 실제 편집 버튼의 비활성 상태와 이유를 단언하세요. 감사 행 개수도 소프트 단언으로 확인하면 감사 행이 빠졌을 때 모델 판정까지 실행됩니다.

- **[TP6801-06] 중간 · [s30-ops-status.spec.ts:127](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/e2e/scenarios/s30-ops-status.spec.ts:127)**  
  `settings` 권한이 없는 계정의 메뉴 숨김과 직접 진입 403은 PERMS와 `BH-ops-status-001~002`에 맞습니다. 알림 확인 API는 HTTP 403만 확인하므로 권한 거부 사유가 달라져도 통과합니다. 실제 알림 ID로 거부하는 경로에서 계약의 `code: FORBIDDEN`과 `detail.reason: no_perm`을 함께 확인하세요.

**⑧ 제품 결함 판정은 두 건 모두 타당합니다.** `BH-system-071`과 목업 `assets/app.js`는 자동 영구 삭제 감사의 ‘한 사람’을 `시스템`으로 명시합니다. `BH-model-527`과 목업 `model.html`은 삭제 보관 중인 해당 영역을 조회 전용으로 열도록 명시합니다. 작업자 보고의 `actor.name: null`과 다른 영역으로의 전환은 각각 사양 위반입니다. 위 집계는 시험 코드에 대한 지적입니다.

커밋 `73392e8d`의 두 파일을 읽기 전용으로 검토했습니다. `git diff --check`는 통과했고, E2E는 실행하지 않았습니다.

### 조정자 판정
- 높음 2(TP6801-01 · 02 — s30 약한 단언) → 수정 1(opus-5-5 medium, t-p3-104). 중간 03 → F-1882, 04 → F-1883, 05 → F-1884, 06 → F-1885. ⑧ 제품 결함 2건 판정 타당 → T-P6-405(D-190).

## 재리뷰 1(Sol medium, 2026-12-18) — 365e6270

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- **TP6801-01 고침** — 요약 다섯 칸의 값·상태·설명, 서비스 행별 표시, DB 연결 수·크기, 마지막 확인 시각을 상태 응답과 대조합니다. 백업 WAL 설명은 분 경계를 고려해 현재와 1분 전 계산값을 허용합니다. [s30-ops-status.spec.ts:49](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/e2e/scenarios/s30-ops-status.spec.ts:49)
- **TP6801-02 고침** — 새로 고침 클릭의 GET 응답이 200인지 확인하고, 해당 응답 본문을 화면과 대조합니다. 전체 점검 시각과 서비스 카드의 마지막 확인 시각이 클릭 전후에 같은지도 확인합니다. [s30-ops-status.spec.ts:221](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/e2e/scenarios/s30-ops-status.spec.ts:221)

`73392e8d`부터 `365e6270`까지의 변경을 정적 검토했고, `git diff --check`는 통과했습니다. E2E와 기대값 변조 확인은 재실행하지 않았습니다.

### 판정(조정자)
- 통과. s31 ⑧이 T-P6-405 제품 결함에 걸리므로 405와 함께 병합 뒤 s30 · s31을 main에서 돌린다.
