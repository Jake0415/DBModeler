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

## 재리뷰 1 (gpt-6.2-sol · medium, 575e00c5..d219b7c5)

치명 0 · 높음 5 · 중간 2 · 낮음 0

T-P6-201 재리뷰 1에서 `575e00c5..d219b7c5`를 검토했습니다. **TP6201-01·03·04·06·09는 미해결**입니다.

**[TP6201-RR1-01] 높음 · TP6201-01**  
`X-Audit-Export-Anchor`는 ID 상한과 시각의 형식만 검증합니다. 발급된 값을 다른 `period`, `kind`, `q`, `act`, `target`에 붙이면 새 조건으로 조각을 계산하고, 형식에 맞게 바꾼 값도 수락합니다. 422 응답의 헤더와 조각 사이에 추가된 행을 제외하는 시험은 있지만, 위조와 필터 불일치는 검증하지 않습니다. F-1421과 수정 지시서 §1에 맞춰 서버가 발급한 기준점에 정규화한 필터와 조회 범위를 결합하고, 변경되거나 일치하지 않는 기준점은 `400 VALIDATION_FORMAT`으로 거절하세요. [audit-log.service.ts:45](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/audit/audit-log.service.ts:45) · [audit-log.service.ts:292](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/audit/audit-log.service.ts:292)

**[TP6201-RR1-02] 높음 · TP6201-03**  
`reconcileJobRuns`는 큐 작업 ID를 기록하지 않고, 같은 큐에서 해당 시도 시작 이후에 완료된 실패가 하나라도 있으면 재시도 소진으로 셉니다. 별개 작업의 실패가 재시도 가능한 `killed` 시도에 연결되고, `readJobs`도 같은 조건으로 장애 알림 입력을 만들 수 있습니다. 설계 §8.10 T-09와 수정 지시서 §3에 맞춰 큐 작업 ID와 시도 번호를 기록하고 해당 작업의 상태로만 확정하세요. 같은 큐의 별개 실패가 판정에 영향을 주지 않는 시험도 필요합니다. [job-runs.ts:120](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/ops/job-runs.ts:120) · [measure.ts:240](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/ops/measure.ts:240)

**[TP6201-RR1-03] 높음 · TP6201-04**  
2초 마감은 `OpsService.status()` 진입 때 시작하므로 그 전에 실행되는 가드의 세션 DB 조회는 마감 밖입니다. 서비스 내부에서도 `SET LOCAL statement_timeout`을 트랜잭션 시작 때 한 번 설정해 후속 문장이 처음 남은 시간을 다시 사용할 수 있습니다. 이 경우 HTTP는 503으로 끝나도 DB 질의는 계속될 수 있습니다. 설계 §8.5와 수정 지시서 §4에 맞춰 요청 진입부터 같은 마감을 전달하고, 질의별로 남은 시간을 적용하거나 마감 시 진행 중인 질의를 취소하세요. 시험은 차단 잠금을 해제하기 전에 질의가 취소됐는지 확인해야 합니다. [guards.ts:54](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/auth/guards.ts:54) · [ops.service.ts:93](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/ops/ops.service.ts:93) · [p6-201-ops.test.ts:172](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/test/integration/p6-201-ops.test.ts:172)

**[TP6201-RR1-04] 높음 · TP6201-06**  
전용 처리 슬롯 1과 전용 풀의 `statement_timeout`은 연결됐습니다. 파일의 256 KiB 제한은 읽기 전 `stat()`에만 적용됩니다. 검사 뒤 파일이 커지면 `readFile()`은 커진 내용을 계속 읽습니다. 현재 시험은 읽기 전에 이미 큰 파일을 거르는 동작을 고정합니다. 수정 지시서 §6에 맞춰 읽는 동안에도 바이트 상한을 적용하고, 파일이 커져도 초과분을 읽지 않는 시험을 추가하세요. [measure.ts:30](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/ops/measure.ts:30) · [measure.test.ts:115](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/test/ops/measure.test.ts:115)

**[TP6201-RR1-05] 높음 · TP6201-09**  
매니페스트에 기대 서비스가 여러 개 있어도, 실제 버전이 없는 서비스는 건너뜁니다. 한 서비스만 일치하고 스키마 조건을 만족하면 나머지 서비스를 확인하지 못한 상태에서도 `same: true`가 됩니다. 현재 시험은 매니페스트 없음, 서비스별 기대 버전, 관측된 불일치, 스키마 범위를 확인합니다. 설계 §8.5와 수정 지시서 §9에 맞춰 필요한 서비스 관측값이 모두 있을 때만 정상을 확정하고, 확인된 불일치가 없으면서 관측값이 빠졌으면 `unk`로 두세요. [measure.ts:109](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/ops/measure.ts:109) · [measure.test.ts:88](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/test/ops/measure.test.ts:88)

**[TP6201-RR1-06] 중간 · TP6201-02**  
새 측정값은 허용 코드의 고정 문구로 변환됩니다. 통합 시험은 `ops.checks`와 `ops.alerts`까지 확인합니다. 수정 지시서 §2가 요구한 상태 API 응답, 전달된 알림, ACK 감사에도 같은 원문 부재 단언을 추가하세요. [ops.test.ts:263](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/test/integration/ops.test.ts:263)

**[TP6201-RR1-07] 중간 · TP6201-08**  
잠금 → 게이트 → `If-Match` 순서와 가드의 `403 detail.reason`은 수정됐습니다. 시험은 없는·해결된·확인된 알림의 상태 코드 우선순위를 고정합니다. 역할을 회수한 세션의 403은 가드에서 끝나도 통과하므로 서비스 재검사 분기를 독립적으로 검증하지 못합니다. 가드 통과 뒤 재검사에서 권한이 거부되는 경우를 별도로 확인하세요. [ops.service.ts:165](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/ops/ops.service.ts:165) · [p6-201-ops.test.ts:141](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/test/integration/p6-201-ops.test.ts:141)

TP6201-05는 출처별 신선도와 오래된 WAL의 복구점 숨김을, TP6201-07은 수신자 부재 후 인계와 advisory lock을 확인했습니다. 103 연동의 `ops.alert` 토픽·처리기·업무 키, sweeper `staleMs`, 발송 성공 시 `to_addr` 갱신도 확인했습니다.

`git diff --check 575e00c5 d219b7c5`는 통과했습니다. 시험은 정적으로 검토했으며 이 세션에서 재실행하지 않았습니다. 작업자가 보고한 08·09·06 일부의 RED 증거 누락은 그대로입니다.

### 조정자 판정(2026-12-18)
- TP6201-02 · 05 · 07 · 08 · 103 켜기 해결. RR1-01 ~ 05(01 · 03 · 04 · 06 · 09 미해결분, 높음 5) → 수정 2(T-P6-201-fix2.md, opus-5-5 medium). RR1-02는 큐 작업 id 칸이 필요해 0050 마이그레이션을 이 작업에 허용(D-187).
- 후속: RR1-06 → F-1840, RR1-07 → F-1841.
- 작업자 자진 보고(08 · 09 · 06 일부 RED 증거 없음) — 기록. 수정 2에서는 RED 먼저를 다시 강조.

## 재리뷰 2 (gpt-6.2-sol · medium, d219b7c5..6bbfc820)

치명 0 · 높음 3 · 중간 1 · 낮음 0

`d219b7c5` → `6bbfc820` 변경분을 검토했습니다. RR1-02와 RR1-03은 보완이 필요합니다. RR1-01의 서명 결합, RR1-04의 파일 읽기 상한, RR1-05의 관측 누락 판정은 반영됐습니다.

**[TP6201-RR2-01] 높음 · RR1-02 미해결**  
큐 작업 ID가 없는 오래된 `running` 기록도 대조 과정에서 `killed`로 확정됩니다. 측정은 시도 번호로 소진 여부를 계산하며, 한도 미만이면 알림 판정에 `ok`를 넘깁니다. 수정 지시서 §고칠 곳 2와 D-187은 ID가 없으면 `unk`로 남기도록 요구합니다. 큐 상태를 확인할 수 없을 때는 미확인 상태를 알림 판정까지 전달하고, 기존 행을 확정 갱신하지 않는 시험을 추가해야 합니다. [job-runs.ts:115](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/ops/job-runs.ts:115) · [measure.ts:274](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/ops/measure.ts:274) · [수정 지시서](/D:/project/DBModeler/docs/impl/specs/T-P6-201-fix2.md:12)

**[TP6201-RR2-02] 높음 · RR1-03 취소 처리 회귀**  
취소 SQL이 요청용 풀을 함께 써서 풀이 꽉 차면 취소도 대기합니다. 이때 여러 문장에 같은 `statement_timeout`이 반복 적용되어 503 이후에도 질의가 남을 수 있습니다. 또한 `xact_start` 확인과 PID에 대한 취소 신호 전송은 원자적이지 않아, 그 사이 연결이 재사용되면 다음 요청의 질의를 취소할 수 있습니다. 설계 §8.5의 전체 마감을 DB 트랜잭션 자체에 적용하고, 풀 포화 시 마감과 연결 재사용 시 취소 격리를 검증해야 합니다. [request-deadline.ts:51](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/common/request-deadline.ts:51) · [PostgreSQL 취소 함수](${`https://www.postgresql.org/docs/18/functions-admin.html`}) · [PostgreSQL 제한 시간 설정](https://www.postgresql.org/docs/18/runtime-config-client.html)

**[TP6201-RR2-03] 높음 · RR1-03 가드 오류 처리 미해결**  
세션 조회에서 PostgreSQL의 `statement_timeout`이 JS 타이머보다 먼저 끝나면 가드는 DB 예외를 그대로 올려 `500 SERVER_INTERNAL`을 반환할 수 있습니다. 비밀번호 기한이 지난 세션의 `pwDays()` 재조회도 요청 마감 밖에 있습니다. 마감으로 인한 DB 예외를 `503 SERVER_UNAVAILABLE`로 통일하고, 기한 안내에는 세션 조회에서 이미 읽은 정책을 사용해야 합니다. [guards.ts:58](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/auth/guards.ts:58) · [guards.ts:69](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/auth/guards.ts:69) · [수정 지시서](/D:/project/DBModeler/docs/impl/specs/T-P6-201-fix2.md:13)

**[TP6201-RR2-04] 중간 · RR1-01 운영 설정 후속**  
운영 서명 키가 없으면 프로세스마다 임시 키를 생성합니다. 이 구성에서는 첫 조각을 발급한 API와 다른 API가 후속 조각을 받거나 API가 재시작되면, 이전 버전에서 이어받을 수 있던 요청이 400으로 실패합니다. 표준 운영 Compose는 두 복제본에 같은 비밀 파일을 마운트하므로, 비밀을 공급하지 않는 배포 구성에 한정된 회귀로 판단했습니다. 해당 구성을 지원하려면 인스턴스가 공유하는 영속 키를 공급해야 합니다. [audit-log.service.ts:49](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/audit/audit-log.service.ts:49) · [compose.prod.yml:150](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/infra/compose.prod.yml:150) · [compose.prod.yml:176](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/infra/compose.prod.yml:176)

작업자가 RED를 확인하지 못했다고 보고한 두 통합 시험도 코드로 확인했습니다. Worker 시험은 같은 큐의 별개 실패를 배제하고 해당 작업의 실패를 알림 판정 입력까지 확인합니다. 실제 알림 생성과 `active` 상태에서 시도 번호가 다른 경우는 단언하지 않습니다. 0050 시험은 기존 행 보존, 운영 역할 읽기·쓰기, 롤백 거부 조건, 롤백 후 재적용을 직접 확인합니다. p6-102는 전체 열 목록의 정확 일치를 유지하고, p6-103은 0049의 번호·태그·위치를 유지하며, 새 시험이 0050의 저널 마지막 위치를 확인합니다.

`git diff --check`를 통과했고 0050 스냅샷 차이와 롤백 해시를 대조했습니다. 통합 시험은 이번 읽기 전용 재리뷰에서 재실행하지 않았습니다.
### 조정자 판정(2026-12-18)
- RR1-01(서명 결합) · RR1-04(파일 상한) · RR1-05(관측 누락) 해결, p6-102 · p6-103 단언 약화 없음 확인.
- RR2-01(RR1-02 미해결) · RR2-02(RR1-03 수정이 만든 회귀 — 요청 풀로 취소 · 연결 재사용 시 다른 요청 질의 취소 위험) · RR2-03(RR1-03 미해결 — 가드 500 · 기한 밖 재조회) → 막는 실패 3 → **수정 3**(T-P6-201-fix3.md, Codex gpt-6.3-astra · high, D-153).
- RR2-04(중간) → F-1847.
- 원인 점검(수정 3 진입 — 조정자): 요청 기한 · 취소 장치가 회차마다 커짐(JS 타이머 + statement_timeout + xact_start 대조 + pg_cancel_backend). 사양 · 계약 문제가 아니라 **설계 선택** 문제로 판단 — 다른 연결에서 취소하는 방식을 버리고, 개발 PG 18.7(docker-compose.dev.yml)이 지원하는 `SET LOCAL transaction_timeout`(PG 17+, 트랜잭션 전체 기한 · 그 연결에만 적용) + 남은 시간 기준 `statement_timeout`으로 DB 쪽 기한을 한 곳에서 걸고, 시간 초과 SQLSTATE(57014 · 25P04 등)를 503 SERVER_UNAVAILABLE로 옮기는 단순한 구조로 지시. 수정 3 뒤 다시 원인 점검.

## 재리뷰 3 (gpt-6.3-astra · high, 6bbfc820..062bd765 — D-166)

치명 0 · 높음 0 · 중간 1 · 낮음 1

**T-P6-201 재리뷰 3 — 막는 실패 없음**

`Jake0415/t-p6-201`의 `6bbfc820..062bd765` 변경분 11개 파일을 검토했습니다.

### 이전 지적 해결 여부

- **TP6201-RR2-01 해결** — 큐 ID가 없는 `running` 행을 변경하지 않고 `unk`로 판정합니다. 두 차례 점검 후 알림 미발생과 해당 큐 작업의 `failed` 상태에 따른 알림 생성까지 시험합니다.
- **TP6201-RR2-02 해결** — `pg_cancel_backend`를 제거했습니다. 풀 대기에도 마감을 적용하며, 늦게 획득한 연결은 SQL 없이 반납합니다. 트랜잭션별 `SET LOCAL transaction_timeout`과 문장별 잔여 `statement_timeout`을 적용하고, 상태 API의 단독 조회도 트랜잭션 안에서 처리합니다.
- **TP6201-RR2-03 해결** — 가드와 서비스가 공통으로 SQLSTATE `57014`, `25P04`, `25P03`을 `503 SERVER_UNAVAILABLE`로 변환합니다. `retryAfter: 30`과 `Retry-After: 30`을 반환하며 비밀번호 기한은 기존 세션 정책을 재사용합니다.

### 후속 지적

**[TP6201-RR3-01] 중간 · 후속 · `apps/api/test/integration/request-deadline.test.ts:75`**

- 문제 — 연결 재사용 시험의 두 번째 요청도 `runWithDeadline`으로 새 제한을 설정합니다. 첫 요청의 설정이 세션에 남더라도 두 번째 요청에서 덮어쓰면 시험을 통과할 수 있습니다.
- 근거 — 수정 지시서 §2의 연결 재사용 시 기한 격리 요구사항. 현재 제품 구현은 `SET LOCAL`을 사용하고 있습니다.
- 고칠 방향 — 첫 트랜잭션 종료 직후 동일 PID의 연결에서 별도 제한을 설정하지 않은 단독 질의로 두 timeout 설정이 원래 값으로 복원됐는지 확인합니다.

**[TP6201-RR3-02] 낮음 · 후속 · `apps/api/test/integration/request-deadline.test.ts:155`**

- 문제 — `dbHits()`는 SQL 실행 횟수가 아니라 풀 연결 획득 횟수를 셉니다. 같은 연결에서 정책을 다시 조회하는 회귀는 검출하지 못합니다.
- 근거 — 수정 지시서 §3의 만료 세션 추가 질의 금지, `apps/api/test/integration/api.ts:108`.
- 고칠 방향 — 세션 조회 이후 별도 정책 조회 SQL이 실행되지 않았음을 직접 단언합니다.

### 검증

`git diff --check 6bbfc820 062bd765`는 통과했습니다. 전달받은 RED 증거인 worker ops 1건 실패와 request-deadline 6건 실패 이후 GREEN은 변경된 시험 코드와 대조했습니다. 읽기 전용 지시에 따라 시험을 재실행하지 않았으며 파일 수정과 커밋도 하지 않았습니다.
### 조정자 판정(2026-12-18)
- RR2-01 ~ 03 해결 — **통과**. RR3-01(중간) → F-1849, RR3-02(낮음) → F-1850.
- 원인 점검(수정 3 뒤 — 조정자): 회차가 늘어난 원인은 사양 · 계약이 아니라 요청 기한 · 취소 설계 선택(다른 연결 취소)과 큐 id 없이 소진을 추정한 구조였다. 수정 3에서 transaction_timeout + 남은 statement_timeout + 풀 대기 상한 + 공통 503 변환으로 단순화해 해결. 환경 요인: worktree에서 main 옛 dist 링크로 typecheck · api:verify가 깨져 임시 tsconfig · 별칭으로 검사(커밋 밖) — 병합 뒤 G4(main 빌드)로 확인. 크기 · 의견 충돌 문제 없음.
- 병합: 201(+103 575e00c5 합침) → main `--no-ff`, G4 통과 뒤 푸시.
