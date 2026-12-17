# T-P6-301 리뷰

## 리뷰 1(gpt-6.2-sol medium, main...5a1de927) — 높음 3 → 수정 1

치명 0 · 높음 3 · 중간 3 · 낮음 0

**[TP6301-01] 높음 · [move-recover.ts:214](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/apps/collab/src/batch/move-recover.ts:214)**  
다른 인스턴스가 `move_out`을 커밋하기 전에 원본 문서를 열어 둔 인스턴스는 DB에서 미완료 이동을 찾아도 편집을 막지 못합니다. `hold()`는 로컬 Y.Doc에 빼기 묶음이 없으면 바로 반환하고, 다음 대조에서도 같은 로컬 상태를 읽습니다. 새 시험은 빼기가 이미 반영된 문서로 시작해 이 경우를 놓칩니다. T-P6-301의 F-1609에 맞춰 DB에 기록된 빼기 갱신에서 차단할 항목을 식별하거나, 문서 상태를 DB와 맞춘 뒤 차단을 설치하세요. 빼기 전 문서를 열어 둔 인스턴스에서도 편집이 거절되는지 확인해야 합니다.

**[TP6301-02] 높음 · [move-recover.ts:245](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/apps/collab/src/batch/move-recover.ts:245)**  
차단 해제 대조가 최대 100행인 조회 결과를 전체 결과로 취급합니다. 미완료 이동이 101건이면 결과에서 밀린 키의 차단을 완료로 판단해 풉니다. 이어지는 문서별 조회도 오래된 100건으로 잘리므로 같은 키를 다시 차단하지 못할 수 있습니다. T-P6-301의 F-1617에 따라 기존 차단 키는 누락 없이 조회해 해제 여부를 결정하고, 새 차단 조회는 다음 페이지까지 진행하도록 고치세요.

**[TP6301-03] 높음 · [move-recover.ts:334](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/apps/collab/src/batch/move-recover.ts:334)**  
DB 시계는 인스턴스 간 시각 차이를 없애지만 이동이 아직 실행 중인지는 알려주지 않습니다. `COLLAB_MOVE_RECOVER_AGE_MS=0`이 허용되고, 양수여도 실행 중 지연이 그 값을 넘으면 다른 인스턴스가 먼저 원본을 복구해 진행 중인 `move_in`을 취소할 수 있습니다. 넣기와 되돌리기의 커밋은 기존 트랜잭션에서 서로 배제되지만, F-1616이 요구한 실행 중 이동 보호는 남습니다. 이동 키별 DB 잠금이나 만료를 관리하는 실행 상태를 실제 이동과 복구가 함께 확인하도록 고치고, 나이 기준을 넘겨도 실행 중인 두 인스턴스 경합을 검증하세요.

**[TP6301-04] 중간 · [move-run.ts:80](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/apps/collab/src/batch/move-run.ts:80)**  
F-1628 주석은 원본을 복구한 503에서 새 이동 키가 필요하다고 설명합니다. 실제 API는 collab의 503을 `unknown`으로 처리하고 공개 응답을 `409 CONFLICT_STATE`의 `collab_unavailable`로 바꿉니다. 호출자는 `reverted`를 받지 못해 진행 중인 이동과 이미 복구된 이동을 구분할 수 없습니다. 이번 변경 범위에서는 내부 RPC와 공개 API의 응답 및 재시도 동작을 각각 정확히 문서화하세요. [API 응답 변환](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/apps/api/src/model-cross-area/collab-move.client.ts:36)

**[TP6301-05] 중간 · [p6-301.test.ts:225](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/apps/collab/test/p6-301.test.ts:225)**  
F-1701 시험은 승계 엔터티 ID를 직접 넘겨 분류 함수만 검증합니다. 실제 `move_in`에서 ID 전달이 빠지거나 감사 행에 `secInherited`를 연결하는 코드가 빠져도 통과합니다. 코드상 `secInherited`는 이동 감사의 `after`로 들어가며 RPC 응답으로 전달되는 경로는 발견되지 않았습니다. 기존 속성 ID를 재사용하는 참조 사본을 실제로 이동시켜 이동 감사에 값이 남고, 별도 보안 감사 행과 RPC 응답에는 노출되지 않는지 확인하세요.

**[TP6301-06] 중간 · [config.ts:139](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/apps/collab/src/config.ts:139)**  
F-1415의 계산은 API `idleMinOf`와 일치합니다. 다만 이전 collab이 시작 시 거부하던 `SESSION_IDLE_MIN=abc`나 소수 입력도 이제 각각 30분과 내림한 값으로 조용히 적용됩니다. 두 서비스의 유효값은 일치시키고, 명시한 값이 보정되면 시작 로그에 설정명과 적용값을 남기세요.

F-1615의 `rev + 1` 단언 변경은 타당합니다. API는 고정 기록과 확정 신청 커밋에서 `expectedRev`를 비교하고, 웹은 현재 버전의 `rev`를 보냅니다. 새 통합 단언은 복구 이후 이전 `rev`로 고정 기록이 실패하는 것을 확인합니다. 실제 두 인스턴스의 메모리 고정은 시험에서 실행하지 않습니다. F-1674의 기한·종료 신호 재확인과 F-1123의 `0 → 1ms` 보정에서도 추가 지적은 없었습니다.

F-1730은 목업도 분류를 기록하므로 기존 동작을 유지한 근거가 맞습니다. F-544는 `neodb_app`에 체크포인트 `DELETE` 권한이 없어 현재 역할에서 정리하려면 마이그레이션이 필요합니다. 후속 설계에서는 구조 기준 §13.1의 자동 시점 보관 규칙과 작업자 제안의 삭제 대상이 일치하는지 확인해야 합니다.

`main...5a1de927`을 정적으로 검토했고 `git diff --check`를 통과했습니다. 리뷰에서는 테스트를 실행하지 않았습니다. 공동 편집 통합 전체는 작업자 보고에서도 메모리 부족으로 완료되지 않았습니다.
- 조정자 판정: 01 · 02 · 03 → 수정 1. 04 · 05 · 06 중간 → F-1754 ~ F-1756. 작업자 자진 보고(run.ts import 한 줄 sed -i)는 결과 이상 없음 — 기록만.

## 재리뷰 1 (gpt-6.2-sol · medium, 5a1de927...10092fc2) — 막는 지적 남음

치명 0 · 높음 2 · 중간 1 · 낮음 0

**[TP6301-RR1-01] 높음 · [move-recover.ts:96](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/apps/collab/src/batch/move-recover.ts:96)**  
잠금용 연결을 빌린 동안 `pg`는 풀의 `error` 리스너를 제거합니다. 이동 도중 이 연결이 끊기면 별도의 리스너가 없어 처리되지 않은 `error` 이벤트가 collab 프로세스를 종료할 수 있습니다. 수정 지시서 TP6301-03에 따라 빌린 연결의 오류를 처리하고 반환을 한 번으로 제한하세요. 잠금을 잃은 실행이 후속 쓰기를 커밋하지 못하도록 DB 쓰기 경계에서도 보장해야 합니다.

**[TP6301-RR1-02] 높음 · [move-recover.ts:95](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/apps/collab/src/batch/move-recover.ts:95)**  
전용 풀 8개가 모두 사용 중이면 `pool.connect()`에 대기 기한이 없습니다. 재요청은 묶음 기한 안에 503을 반환하지 못할 수 있고, sweep·onOpen의 `waitMs=0` 호출도 풀에서 대기합니다. 수정 지시서 TP6301-03에 맞춰 연결 획득부터 잠금 조회까지 하나의 기한을 적용하고, 기한이 지난 뒤 전달된 연결도 반환하세요. 복구의 즉시 시도는 풀이 포화되면 막기 경로로 넘어가야 합니다.

**[TP6301-RR1-03] 중간 · [p6-301-fix1.test.ts:105](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/apps/collab/test/p6-301-fix1.test.ts:105)**  
TP6301-01 시험은 비어 있는 저장 대기열만 다룹니다. 실제 `batchBegin()`은 DB 재생 전에 대기열을 비웁니다. 다른 인스턴스의 `move_out`이 다음 순번을 먼저 커밋하면 기존 충돌 처리로 문서를 닫고, ACK를 받지 못한 편집의 재전송을 클라이언트에 맡깁니다. 이 경합을 시험에 추가해 막기 전에 받은 편집이 재접속 뒤 한 번만 반영되는지 확인하세요.

`5a1de927...10092fc2`만 검토했습니다. DB에 저장된 갱신은 `lastSeq` 이후부터 순서대로 재생되며 저장 대기열에 다시 들어가지 않습니다. 101건 조회는 고유한 묶음 ID를 커서로 사용해 페이지 경계의 중복·누락을 피합니다. 정상 연결에서는 sweep·onOpen이 잠금 경합 중 되돌리기를 건너뛰며, 복구 나이 최소값은 1,000ms입니다.

`git diff --check`와 관련 단위 시험 25개가 통과했습니다. 위 경합 및 연결 장애는 정적으로 검토했으며 통합 시험은 실행하지 않았습니다.
- 조정자 판정: RR1-01 · 02(높음 — 이번 수정의 잠금 코드가 만든 회귀) → **수정 2**(opus-5-5 medium). RR1-03 중간 → F-1767.

## 재리뷰 2 (gpt-6.2-sol · medium, 10092fc2...847951a4) — 막는 지적 남음

치명 0 · 높음 3 · 중간 0 · 낮음 0

**[TP6301-RR2-01] 높음 · [run.ts:52](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/apps/collab/src/batch/run.ts:52)**  
`pg_locks` 확인이 성공한 뒤 실제 `COMMIT`은 별도 DB 명령으로 실행됩니다. 그 사이에 잠금 연결이 끊기면 다른 실행이 같은 키를 획득할 수 있고, 기존 이동이나 복구도 커밋할 수 있습니다. 수정 2 지시서 RR1-01의 보장을 충족하려면 잠금을 보유한 DB 세션에서 쓰기 트랜잭션을 실행하는 등, 잠금 소유권이 커밋까지 유지되는 구조가 필요합니다.

**[TP6301-RR2-02] 높음 · [move-recover.ts:339](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/apps/collab/src/batch/move-recover.ts:339)**  
복구의 쓰기 가드는 실행을 시작할 때 획득한 잠금 대신, 검사 시점에 `leases`에 등록된 잠금을 사용합니다. `sweep` 복구가 잠금을 잃은 뒤 `onOpen`이 같은 키를 획득하면, 새 잠금이 맵을 덮어쓰고 `recover()`는 기존 작업을 재사용합니다. 이때 기존 작업이 새 잠금으로 검사를 통과할 수 있습니다. RR1-01에 맞춰 각 실행의 쓰기 가드에 그 실행이 처음 획득한 `MoveLease`를 고정하고, 두 복구 경로가 겹치는 회귀 시험을 추가하세요.

**[TP6301-RR2-03] 높음 · [move-recover.ts:155](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/apps/collab/src/batch/move-recover.ts:155)**  
RR1-02의 풀 포화 시 즉시 반환과 늦게 도착한 연결 반환은 구현됐습니다. 다만 기한 타이머는 연결 획득에서 끝납니다. 잠금 조회가 기한 뒤 성공해도 잠금을 반환하며, 재시도 대기에서 기한을 넘긴 뒤에도 조회를 시작할 수 있습니다. 하나의 절대 기한을 조회와 재시도에도 적용하고, 기한 만료 시 진행 중인 조회가 뒤늦게 잠금을 잡아 남기지 않도록 해당 연결을 정리하세요.

`10092fc2...847951a4`만 검토했습니다. 빌린 연결의 `error` 처리와 `release(err)` 1회 반환은 확인했습니다. 변경된 단위 시험 2파일 21건이 Vitest 스레드 방식으로 통과했고, `git diff --check`도 통과했습니다. 통합 시험은 실행하지 않았습니다.
- 조정자 판정: RR2-01 · 02(RR1-01 미완) · 03(RR1-02 미완) → **수정 3**(Codex gpt-6.3-astra high, D-153). 수정 3 뒤 원인 점검.
