# T-P6-201 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 8b3c843c..1174d47f)

치명 0 · 높음 9 · 중간 5 · 낮음 0

T-P6-201 리뷰 1 결과입니다. `Jake0415/t-p6-201`의 `8b3c843c..1174d47f` 변경 40개 파일을 지정 사양과 대조했습니다.

### 높음

**[TP6201-01] 높음 · [audit-log.service.ts:270](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/audit/audit-log.service.ts:270)**  
각 CSV 조각은 요청 시점의 감사 로그에 `OFFSET`을 다시 적용합니다. 첫 조각의 다운로드 감사가 조회 조건에 포함되면 그 행이 다음 조각의 경계를 밀어 기존 행이 중복됩니다. 기간 경계나 조회 대상이 바뀌면 누락도 생길 수 있습니다. F-1421의 모든 조각이 같은 조회 기준을 공유하도록 내보내기 기준점과 필터를 고정하고, 조각 사이에 감사 행이 추가돼도 원본 행이 한 번씩만 내려오는지 검사해야 합니다.

**[TP6201-02] 높음 · [measure.ts:131](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/ops/measure.ts:131)**  
`ops.backup_runs.error` 원문이 백업 알림 본문과 정기 작업 메모로 넘어갑니다. 상태 API가 두 값을 반환하고 ACK 감사에도 알림 본문이 저장되므로, 원문에 내부 경로나 비밀값이 들어 있으면 여러 경로로 퍼집니다. 설계 §8.8과 API 오류 정보 정책에 맞게 허용된 오류 코드만 고정 안내 문구로 매핑하고, 원문이 API·알림·감사에 남지 않는지 검사해야 합니다.

**[TP6201-03] 높음 · [job-runs.ts:79](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/ops/job-runs.ts:79)**  
프로세스가 강제 종료되면 `rec.end`가 실행되지 않아 마지막 시도가 `running`으로 남습니다. 큐에서 그 시도를 최종 실패로 처리해도 점검은 `ops.job_runs`의 `running`을 읽고 `opsJobAlertInput`에 전달하므로, 재시도가 소진된 장애를 놓칩니다. 설계 §8.10 T-09에 맞춰 큐 작업 ID와 시도를 기록하고, 큐에서 종료된 시도와 남아 있는 `running` 행을 대조해 `killed`와 소진 여부를 확정해야 합니다.

**[TP6201-04] 높음 · [ops.service.ts:74](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/ops/ops.service.ts:74)**  
2초 제한은 `/readyz` 요청에만 적용됩니다. 상태 API는 DB 읽기를 함께 기다리고, 이후 `checks.stale` 쓰기와 재조회까지 수행합니다. DB 풀 대기나 잠금이 길어지면 설계 §8.5의 상태 API 전체 2초 제한을 넘깁니다. 요청 전체에 하나의 마감 시각을 적용해 서비스 응답은 부분 결과로 반환하고, 필수 DB 읽기를 끝내지 못하면 계약의 `503 SERVER_UNAVAILABLE`을 반환하도록 해야 합니다.

**[TP6201-05] 높음 · [ops-status.ts:44](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/ops/ops-status.ts:44)**  
카드의 대표 행이나 가장 최근 행이 다른 구성 값의 오래됨을 가립니다. 예를 들어 백업 카드가 `backup.run`만으로 `fresh`를 받고, 오래된 `backup.wal`의 저장된 `ok`가 `opsRecoverPoint`에 그대로 전달돼 복구 가능 시점이 계속 표시됩니다. 인증서 타일도 `clock`이 최신이면 오래된 인증서 값을 신선하게 표시할 수 있습니다. 설계 §8.4·§8.6과 `OpsCards` 계약에 맞춰 각 출처의 시각과 읽기 실패를 판정하고, 오래된 WAL 상태에서는 복구점을 숨겨야 합니다. 신선한 값과 오래된 값이 섞인 응답으로 `opsTiles`와 `opsBanner`까지 확인해야 합니다.

**[TP6201-06] 높음 · [jobs/index.ts:144](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/jobs/index.ts:144)**  
운영 점검이 만료·메일 작업과 앱 DB 풀을 공유하고, 큐 소비 동시성에도 공통 설정을 사용합니다. 또한 `measure.ts`의 시간 제한은 대기를 끝낼 뿐 진행 중인 질의를 취소하지 않으며, 호스트 파일 읽기에는 그 제한도 적용되지 않습니다. 업무 적체나 느린 질의가 점검을 밀어낼 수 있습니다. 설계 §8.6의 전용 처리 슬롯 1개와 점검별 10초 제한을 적용하고, 필요한 연결을 워커 예산에 반영해야 합니다.

**[TP6201-07] 높음 · [notify.ts:62](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/ops/notify.ts:62)**  
수신자가 없으면 처리기가 로그를 남기고 정상 반환합니다. outbox는 그 행을 전달 완료로 표시하므로, 이후 적격자가 생겨도 보류된 알림을 다시 전달할 경로가 없습니다. 설계 §8.7에 맞춰 보류 상태를 유지하고, 적격자가 생겼을 때 아직 열린 발생을 중복 없이 전달해야 합니다.

**[TP6201-08] 높음 · [ops.service.ts:140](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/ops/ops.service.ts:140)**  
ACK가 행 잠금과 `opsAckGate`보다 먼저 `If-Match`를 파싱합니다. 헤더가 없거나 잘못되면 알림이 없거나 이미 해결·확인된 경우에도 계약의 `404`·`409` 대신 `400`이 우선합니다. 일반 `settings` 가드의 `403`에도 ACK 계약이 요구하는 `detail.reason: no_perm`이 없습니다. `opsAckAlert` 계약 순서대로 잠금과 게이트 뒤에 헤더를 검사하고, 가드와 서비스 양쪽의 403 응답을 검증해야 합니다.

**[TP6201-09] 높음 · [measure.ts:110](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/ops/measure.ts:110)**  
버전 점검은 실행 중인 서비스의 버전 문자열이 모두 같은지로 정상 여부를 결정합니다. 서비스별 기대 버전이 서로 다른 정상 설치를 장애로 판정할 수 있고, 모두 같은 구버전이나 스키마 비호환은 놓칩니다. 설계 §8.5에 따라 설치 매니페스트의 서비스별 기대 버전과 스키마 호환 범위를 기준으로 판정하고, 근거가 없으면 `unk`로 표시해야 합니다.

### 중간

**[TP6201-10] 중간 · [job-runs.ts:79](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/ops/job-runs.ts:79)**  
`scheduled_for`를 각 시도의 실행 시각으로 다시 계산해, 대기나 재시도가 다음 예약 시각을 넘기면 같은 큐 작업의 시도가 다른 예약 건으로 기록됩니다. 최초 예약 시각을 작업에 고정하고 재시도에서도 재사용해야 합니다.

**[TP6201-11] 중간 · [audit-log.controller.ts:41](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/audit/audit-log.controller.ts:41)**  
F-1421의 422 본문은 실행 시 `detail`을 반환하지만, OpenAPI 응답은 `AuditExportTooManyDetail`을 참조하지 않습니다. 생성 클라이언트에서는 여전히 `detail?: unknown`입니다. 422 응답 스키마에 코드와 필수 `detail`을 연결하고 계약 대조 시험에서 응답의 참조까지 검사해야 합니다.

**[TP6201-12] 중간 · [ops-jobs.ts:98](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/ops/ops-jobs.ts:98)**  
1년 보존 정리에서 `running`인 정기 작업과 백업 기록을 계속 제외합니다. 강제 종료나 호스트 중단으로 끝 상태를 기록하지 못한 행은 1년을 지나도 남습니다. 실제 실행 중인 기록을 보호하면서 종료가 확인된 오래된 기록은 보존 정리에 포함해야 합니다.

**[TP6201-13] 중간 · [ops-status.ts:126](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/ops/ops-status.ts:126)**  
알림 커서의 ID 검사가 UUID 구조를 확인하지 않아 잘못된 값이 DB의 UUID 변환까지 도달하면 질의 오류가 납니다. 커서 디코딩 단계에서 UUID 형식을 검증해 `400 VALIDATION_MALFORMED`로 처리해야 합니다.

**[TP6201-14] 중간 · [T-P6-201 지시서:27](/D:/project/DBModeler/docs/impl/specs/T-P6-201.md:27)**  
작업자 보고의 `ops-jobs.ts` 커버리지는 단위 55%, 통합 63%입니다. 두 실행의 합산 결과가 없어 G1의 파일별 80% 충족을 확인할 수 없습니다. 두 실행의 커버리지 데이터를 합친 파일별 결과를 제출해야 합니다.

`git diff --check`는 통과했습니다. 이 리뷰에서는 단위·통합 시험을 재실행하지 않았습니다.

### 조정자 판정(2026-12-18)
- 막는 실패: TP6201-01 ~ 09(높음 9) 모두 채택 → 수정 1(T-P6-201-fix1.md, opus-5-5 medium). 같은 회차에 T-P6-103(재리뷰 2 통과) 브랜치를 합치고 ops.alert 토픽 · sweeper staleMs · mail-send to_addr를 켠다.
- 09(버전 판정)는 설치 매니페스트가 없으면 unk — 매니페스트 생성은 701 몫.
- 후속: TP6201-10 → F-1829, 11 → F-1830, 12 → F-1831, 13 → F-1832, 14 → F-1833(합산 커버리지는 수정 1 보고에서 다시 요구). infra 할 일 → F-1834(701).
- 작업자 자진 보고(heredoc 임시 시험 파일 · 조회 스크립트를 만들었다 지움, 커밋 없음) — 기록만.
