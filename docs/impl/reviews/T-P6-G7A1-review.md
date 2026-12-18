# T-P6-G7A1 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 2026-12-19) — 커밋 b2914eda · 190f5f3d

치명 0 · 높음 1 · 중간 4 · 낮음 0

**[TP6G7A1-01] 높음 · [apps/worker/src/jobs/common-apply.ts:141](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/worker/src/jobs/common-apply.ts:141)**  
문제 — 공통표준의 마지막 승인은 worker에 반영을 맡긴다. worker가 사전 항목과 결재 완료를 커밋해도 `dict` 신호가 발행되지 않아, 결재를 볼 수 없는 모델 화면은 이 경로에서 표준 연결 판정을 다시 읽지 않는다.  
근거 — `T-P6-G7A1.md` §1은 API와 worker의 사전 반영 커밋을 모두 포함한다.  
고칠 방법 — worker의 반영 트랜잭션에서 기존 `signalChanged`로 `dict`와 고정값 `*`를 발행한다. 기존 공통표준 통합 시험에 커밋 시 1건과 롤백 시 0건을 단언한다.

**[TP6G7A1-02] 중간 · [apps/web/src/notify/NotifyWatch.tsx:70](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/web/src/notify/NotifyWatch.tsx:70)**  
문제 — `dict` 타이머는 컴포넌트가 언마운트될 때만 취소된다. 신호를 받은 직후 SSE가 세션 종료나 계정 전환으로 닫히면, 예약된 콜백이 살아 있어 종료 처리 뒤에도 모델 조회를 시작하거나 다시 예약할 수 있다.  
고칠 방법 — 구독을 종료하는 경로에서 타이머를 취소하고, 신호 직후 연결이 닫히면 조회가 발생하지 않는지 확인한다.

**[TP6G7A1-03] 중간 · [packages/api-client/contract/fragments/notify.openapi.json:1451](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/packages/api-client/contract/fragments/notify.openapi.json:1451)**  
문제 — API 디코더는 `dict`의 `id`를 `*`로 제한하지만, OpenAPI 스키마는 임의 문자열을 허용한다. 계약 시험도 `*`의 허용과 설명 문구만 검사해 식별자가 들어간 신호를 스키마가 거부하는지 확인하지 못한다.  
고칠 방법 — `what=dict`일 때만 `id`를 `*`로 제한하고, 기존 이벤트의 문자열 ID는 유지한다. 계약 시험에 잘못된 `dict` ID 거부를 추가하고 생성물을 갱신한다.

**[TP6G7A1-04] 중간 · [apps/api/test/integration/p6-g7a1-dict-signal.test.ts:85](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/test/integration/p6-g7a1-dict-signal.test.ts:85)**  
문제 — 재검사 실패 시험은 반영 전에 거부되는 경로를 검사한다. 신호 등록 이후 롤백했을 때 미전송되는지는 확인하지 않는다. [수신자 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/test/integration/events.test.ts:278)도 같은 DB의 API 두 인스턴스로 실행해 정지 계정 차단은 확인하지만, 별도 기관 DB로의 미전파는 확인하지 않는다.  
고칠 방법 — 신호 등록 이후 실패를 유도해 데이터와 신호가 함께 롤백되는지 확인하고, 별도 DB의 열린 SSE가 신호를 받지 않는 경우를 단언한다.

**[TP6G7A1-05] 중간 · [apps/web/test/notify.test.ts:278](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/web/test/notify.test.ts:278)**  
문제 — 새 디바운스 시험이 단독 실행에서는 통과했지만, 변경 태그를 모아 실행했을 때 두 번째 조회가 기대한 2회에 이르지 못했다. 또한 일부 계약·API 단언은 추적 ID가 주석에만 있어 시험 제목으로 추적할 수 없다.  
고칠 방법 — 화면 활성 상태와 디바운스 시간을 시험에서 명시적으로 제어하고, 관련 계약·API 시험 제목에 `[F-1159]`와 `[F-1160]`을 붙인다.

F-1160은 collab이 판정에 사용한 `lastSeq`를 409로 전달한다. WorkPanel이 중간 순번에서는 확인을 유지하고, 같은 순번에서는 기존 확인으로 진행하며, 더 새 순번에서는 다시 확인하는 경로를 확인했다. 두 OpenAPI 스키마는 계약 조각과 API 내보내기 결과가 일치했다. 생성 타입에는 `dict`와 선택 필드 `seq`가 추가됐다.

**검증 환경** — 보고된 16건 중 API 13건은 이 worktree에서 재현됐다. 같은 명령으로 관련 시험·실패 경로의 소스가 동일한 별도 체크아웃에서는 15건 모두 통과했다. 이번 변경보다 worktree의 모의 모듈 해석 차이를 가리키는 결과다. `dbcat-read` 3건은 임시 디렉터리 생성이 `EPERM`으로 막혀 원래 실패를 재현하지 못했다. 별도 변경 파일 묶음은 150건 통과, 기존 알림 시험 6건 실패, 임시 파일 권한 오류로 시험 파일 1개가 시작되지 않았다. 통합·E2E는 재실행하지 않았다.

치명 0 · 높음 1 · 중간 4 · 낮음 0
- 조정자 판정: 막는 실패 = 01(높음) → 수정 1(opus medium). 02 ~ 05 → F-1928 ~ F-1931(중간).

## 재리뷰 1 (gpt-6.2-sol · medium, 2026-12-19) — 수정 1 커밋 d991ab57 · 551b0f53

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**TP6G7A1-01 해결.** 공통표준 반영은 `applyAll` 성공 직후 같은 트랜잭션에서 `pg_notify`로 `dict(*)` 신호를 등록한다. 커밋 때만 전달되며 `beforeCommit` 예외나 최종 상태 갱신 실패로 롤백되면 신호도 사라진다. 재검사 실패는 신호 등록 전에 기존 `markFailed` 경로로 처리된다. 반영 실패와 재시도 처리에서 이번 수정으로 생긴 회귀는 확인되지 않았다. [common-apply.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/worker/src/jobs/common-apply.ts:137)

worker에서 사전 항목을 바꾸는 다른 경로는 확인되지 않았다. `dict-rediag`는 `dict.item_diags` 진단 캐시를 갱신하고, `dict-batch-ctx`·`common-read`·`code-lookup`은 사전을 조회한다.

**F-1159 통합시험**은 별도 PostgreSQL `LISTEN` 연결에서 `beforeCommit` 예외로 롤백한 뒤 0건, 병렬·중복 실행을 포함한 성공 커밋 뒤 정확히 1건과 `{t:"changed",what:"dict",id:"*"}`를 확인한다. 재검사 실패 0건과 새 회차 성공 1건도 검사한다. [common-editions.test.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/worker/test/integration/common-editions.test.ts:132)

지정된 diff를 정적으로 검토했고 `git diff --check`를 통과했다. 작업자 보고에는 RED에서 신호 누락으로 실패, GREEN에서 통합시험 16/16 통과로 기록되어 있다. 이 재리뷰에서는 시험을 재실행하지 않았다.

치명 0 · 높음 0 · 중간 0 · 낮음 0
- 조정자 판정: 통과 → 병합.
